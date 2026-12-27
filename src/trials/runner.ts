import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdtempSync,
  openSync,
  realpathSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { INVENTORY_GROUPS } from '../../adapters/public.ts';
import { key, parseRanking, rankingDateNs } from '../../adapters/ranking.ts';
import { isAliasBlocked } from '../rank.ts';
import { isGlobalSettingsPath, isUnsafeAcpGlobalPath } from '../sandbox.ts';
import {
  KILL_GRACE_MS,
  killProcessTree,
  parseOpenCodeEventLine,
  resolveOpenCodeBinary,
  USE_PROCESS_GROUP,
  waitForProcessGroupExit,
} from '../team-run.ts';
import type { Group, Listing, Result, Role } from '../types.ts';
import {
  evaluateTrialTask,
  TASKS_PER_ROLE,
  TRIAL_SUITE,
  TRIAL_SUITE_SOURCE,
  TRIAL_SUITE_VERSION,
} from './suite.ts';

export const DEFAULT_TRIAL_TIMEOUT_MS = 60_000;
export const MIN_TRIAL_TIMEOUT_MS = 1_000;
export const MAX_TRIAL_TIMEOUT_MS = 600_000;

const MAX_TEXT_BYTES = 131_072;
const MAX_LINE_BYTES = 1_048_576;
const MANAGED_OUTPUT_MODE = 0o600;
const SYNTHETIC_PREFIX = 'example-vendor/';
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;
const NOFOLLOW = constants.O_NOFOLLOW ?? 0;

export class TrialRunError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(`trial ${code}`);
    this.name = 'TrialRunError';
    this.code = code;
  }
}

export type TrialRoleAggregate = {
  passed: number;
  failed: number;
  total: number;
};

export type TrialEvidenceRow = {
  group: Group;
  id: string;
  checks: Record<string, never>;
  roles: Record<Role, Result>;
};

export type TrialEvidenceDocument = {
  version: 1;
  rows: TrialEvidenceRow[];
};

export type TrialRunReport = {
  mode: 'aggregate';
  demo: boolean;
  status: 'done' | 'stopped';
  reason: string;
  group: Group | 'all';
  suiteVersion: number;
  tasksPerRole: number;
  models: number;
  tasksRun: number;
  steps: number;
  costZero: boolean;
  timeouts: number;
  errors: number;
  roles: Record<Role, TrialRoleAggregate>;
  written: boolean;
  checksAutoSet: false;
};

export type TrialRunResult = {
  report: TrialRunReport;
  evidence: TrialEvidenceDocument | null;
};

export type TrialRunInput = {
  catalog: unknown;
  prices: unknown;
  group?: Group;
  out?: string;
  timeoutMs?: number;
  demo?: boolean;
};

export type TrialRunDeps = {
  binary?: string;
  env?: NodeJS.ProcessEnv;
  now?: () => number;
};

function fail(code: string): never {
  throw new TrialRunError(code);
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function emptyRolesAggregate(): Record<Role, TrialRoleAggregate> {
  return {
    lead: { passed: 0, failed: 0, total: 0 },
    coder: { passed: 0, failed: 0, total: 0 },
    reviewer: { passed: 0, failed: 0, total: 0 },
  };
}

function buildTrialOpenCodeEnv(baseEnv: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(baseEnv)) {
    if (value === undefined) continue;
    if (name.startsWith('CODYSSEUS_')) continue;
    if (name.startsWith('OPENCODE_') && name.includes('CONFIG')) continue;
    env[name] = value;
  }
  env.OPENCODE_DISABLE_AUTOUPDATE = 'true';
  return env;
}

function isUnsafeGlobalPath(targetPath: string): boolean {
  return isGlobalSettingsPath(targetPath) || isUnsafeAcpGlobalPath(targetPath);
}

function validateOutputPath(outPath: string): { parent: string; target: string } {
  if (typeof outPath !== 'string' || outPath.trim().length === 0 || CONTROL_CHARS.test(outPath)) {
    fail('invalid-out');
  }
  if (outPath.endsWith('/') || outPath.endsWith('\\')) fail('invalid-out');
  const resolved = resolve(outPath);
  const rawParent = dirname(resolved);
  const fileName = basename(resolved);
  if (fileName.length === 0 || fileName === '.' || fileName === '..') fail('invalid-out');
  if (isUnsafeGlobalPath(resolved) || isUnsafeGlobalPath(rawParent)) fail('unsafe-out');

  let parentStat;
  try {
    parentStat = lstatSync(rawParent);
  } catch {
    fail('invalid-out');
  }
  if (parentStat.isSymbolicLink() || !parentStat.isDirectory()) fail('invalid-out');

  let canonicalParent: string;
  try {
    canonicalParent = realpathSync(rawParent);
  } catch {
    fail('invalid-out');
  }
  const target = join(canonicalParent, fileName);
  if (isUnsafeGlobalPath(canonicalParent) || isUnsafeGlobalPath(target)) fail('unsafe-out');

  try {
    const existing = lstatSync(target);
    if (existing.isSymbolicLink() || !existing.isFile() || existing.nlink !== 1) fail('invalid-out');
    if (typeof process.getuid === 'function' && existing.uid !== process.getuid()) fail('invalid-out');
  } catch (error) {
    if (error instanceof TrialRunError) throw error;
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') fail('invalid-out');
  }

  return { parent: canonicalParent, target };
}

function closeBestEffort(fd: number): void {
  try {
    closeSync(fd);
  } catch {
    // Original filesystem failure takes precedence.
  }
}

function writeEvidenceAtomic0600(outPath: string, evidence: TrialEvidenceDocument): void {
  const { parent, target } = validateOutputPath(outPath);
  const bytes = Buffer.from(`${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
  const temporary = join(parent, `.codysseus-trial-${randomBytes(8).toString('hex')}.tmp`);
  let created = false;
  let fd: number | null = null;
  try {
    fd = openSync(
      temporary,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | NOFOLLOW,
      MANAGED_OUTPUT_MODE,
    );
    created = true;
    fchmodSync(fd, MANAGED_OUTPUT_MODE);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) fail('write-failed');
    if (process.platform !== 'win32' && (stat.mode & 0o777) !== MANAGED_OUTPUT_MODE) {
      fail('write-failed');
    }
    let offset = 0;
    while (offset < bytes.length) {
      offset += writeSync(fd, bytes, offset, bytes.length - offset);
    }
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    renameSync(temporary, target);
  } catch (error) {
    if (fd !== null) closeBestEffort(fd);
    if (created) {
      try {
        rmSync(temporary, { force: true });
      } catch {
        // Best-effort cleanup of the temp file created by this call.
      }
    }
    if (error instanceof TrialRunError) throw error;
    fail('write-failed');
  }
}

function selectEligibleListings(
  catalog: unknown,
  prices: unknown,
  group: Group | undefined,
  demo: boolean,
  nowNs: bigint,
): Listing[] {
  const parsed = parseRanking(catalog, prices);
  const sorted = [...parsed.listings].sort((left, right) => {
    const groups = INVENTORY_GROUPS.indexOf(left.group) - INVENTORY_GROUPS.indexOf(right.group);
    return groups !== 0 ? groups : compareText(left.id, right.id);
  });

  const eligible: Listing[] = [];
  for (const listing of sorted) {
    if (group !== undefined && listing.group !== group) continue;
    if (isAliasBlocked(listing.id)) continue;
    const price = parsed.prices.get(key(listing));
    if (price === undefined || price.kind !== 'zero') continue;
    if (rankingDateNs(price.checkedAt) > nowNs) continue;
    if (demo && !listing.id.startsWith(SYNTHETIC_PREFIX)) {
      fail('non-synthetic-model');
    }
    eligible.push(listing);
  }
  if (eligible.length === 0) fail('no-eligible-models');
  return eligible;
}

export async function runRoleTrials(
  input: TrialRunInput,
  deps: TrialRunDeps = {},
): Promise<TrialRunResult> {
  const demo = input.demo === true;
  if (input.group !== undefined && !INVENTORY_GROUPS.includes(input.group)) {
    fail('invalid-group');
  }
  const timeoutMs = input.timeoutMs ?? DEFAULT_TRIAL_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < MIN_TRIAL_TIMEOUT_MS || timeoutMs > MAX_TRIAL_TIMEOUT_MS) {
    fail('invalid-timeout');
  }
  if (input.out !== undefined) {
    validateOutputPath(input.out);
  }

  const nowMs = (deps.now ?? Date.now)();
  if (!Number.isFinite(nowMs)) fail('invalid-clock');
  const nowNs = BigInt(Math.trunc(nowMs)) * 1_000_000n;
  const checkedAt = new Date(Math.trunc(nowMs)).toISOString();

  const eligible = selectEligibleListings(input.catalog, input.prices, input.group, demo, nowNs);
  const baseEnv = deps.env ?? process.env;
  const binary = demo ? null : (deps.binary ?? resolveOpenCodeBinary(baseEnv));
  const opencodeEnv = buildTrialOpenCodeEnv(baseEnv);

  const runDir = mkdtempSync(join(tmpdir(), 'codysseus-trial-'));
  try {
    chmodSync(runDir, 0o700);
  } catch {
    // Best-effort hardening on platforms supporting POSIX chmod.
  }

  const rolesAggregate = emptyRolesAggregate();
  const rows: TrialEvidenceRow[] = [];
  let tasksRun = 0;
  let totalZeroSteps = 0;
  let timeouts = 0;
  let errors = 0;
  let costAborted = false;
  let interrupted = false;
  let activeChild: ChildProcess | null = null;

  const onSignal = (): void => {
    interrupted = true;
    killProcessTree(activeChild);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  const graderTimeoutMs = Math.min(timeoutMs, 5_000);

  try {
    for (const listing of eligible) {
      if (costAborted || interrupted) break;
      const rolePassed: Record<Role, number> = { lead: 0, coder: 0, reviewer: 0 };

      for (const task of TRIAL_SUITE) {
        if (costAborted || interrupted) break;
        tasksRun += 1;
        rolesAggregate[task.role].total += 1;

        if (demo) {
          totalZeroSteps += 1;
          const verdict = await evaluateTrialTask(task, task.referenceResponse, {
            timeoutMs: graderTimeoutMs,
          });
          if (verdict.passed) {
            rolePassed[task.role] += 1;
            rolesAggregate[task.role].passed += 1;
          } else {
            rolesAggregate[task.role].failed += 1;
          }
          continue;
        }

        const sessionID = `ses_cd_trial_${randomBytes(12).toString('hex')}`;
        const child = spawn(
          binary ?? '',
          [
            'run',
            '--standalone',
            '--archived',
            '--session',
            sessionID,
            '--model',
            listing.id,
            '--format',
            'json',
            task.prompt,
          ],
          {
            cwd: runDir,
            shell: false,
            detached: USE_PROCESS_GROUP,
            env: opencodeEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
          },
        );
        activeChild = child;

        let collectedText = '';
        let collectedBytes = 0;
        let lineBuffer = '';
        let taskZeroSteps = 0;
        let taskError = false;
        let lineOverflow = false;
        let timedOut = false;
        let spawnError = false;

        const handleEventLine = (rawLine: string): void => {
          if (costAborted) return;
          const evt = parseOpenCodeEventLine(rawLine);
          if (evt.kind === 'text') {
            if (collectedBytes < MAX_TEXT_BYTES) {
              const remainingBytes = MAX_TEXT_BYTES - collectedBytes;
              const chunkBytes = Buffer.byteLength(evt.text, 'utf8');
              if (chunkBytes <= remainingBytes) {
                collectedText += evt.text;
                collectedBytes += chunkBytes;
              } else {
                collectedText += Buffer.from(evt.text, 'utf8').subarray(0, remainingBytes).toString('utf8');
                collectedBytes = MAX_TEXT_BYTES;
              }
            }
          } else if (evt.kind === 'step_finish') {
            if (!evt.costZero) {
              costAborted = true;
              killProcessTree(child);
              return;
            }
            taskZeroSteps += 1;
            totalZeroSteps += 1;
          } else if (evt.kind === 'error') {
            taskError = true;
          }
        };

        const timer = setTimeout(() => {
          timedOut = true;
          killProcessTree(child);
        }, timeoutMs);
        timer.unref();

        const exitCode = await new Promise<number | null>((resolveClose) => {
          child.stdout?.setEncoding('utf8');
          child.stdout?.on('data', (chunk: string) => {
            if (costAborted || lineOverflow) return;
            lineBuffer += chunk;
            let newlineIndex = lineBuffer.indexOf('\n');
            while (newlineIndex !== -1) {
              const line = lineBuffer.slice(0, newlineIndex);
              lineBuffer = lineBuffer.slice(newlineIndex + 1);
              handleEventLine(line);
              if (costAborted) {
                lineBuffer = '';
                return;
              }
              newlineIndex = lineBuffer.indexOf('\n');
            }
            if (Buffer.byteLength(lineBuffer, 'utf8') > MAX_LINE_BYTES) {
              lineOverflow = true;
              lineBuffer = '';
              killProcessTree(child);
            }
          });
          child.stderr?.resume();
          child.once('error', () => {
            spawnError = true;
            resolveClose(null);
          });
          child.once('close', (code) => {
            if (!costAborted && !lineOverflow && !timedOut && lineBuffer.length > 0) {
              handleEventLine(lineBuffer);
            }
            lineBuffer = '';
            resolveClose(code);
          });
        });

        clearTimeout(timer);
        await waitForProcessGroupExit(child, KILL_GRACE_MS + 1_000);
        if (activeChild === child) activeChild = null;

        if (costAborted || interrupted) {
          rolesAggregate[task.role].failed += 1;
          break;
        }
        if (timedOut) {
          timeouts += 1;
          rolesAggregate[task.role].failed += 1;
          continue;
        }
        if (spawnError || exitCode !== 0 || taskError || lineOverflow || taskZeroSteps === 0) {
          errors += 1;
          rolesAggregate[task.role].failed += 1;
          continue;
        }

        const verdict = await evaluateTrialTask(task, collectedText, {
          timeoutMs: graderTimeoutMs,
        });
        if (verdict.passed) {
          rolePassed[task.role] += 1;
          rolesAggregate[task.role].passed += 1;
        } else {
          rolesAggregate[task.role].failed += 1;
        }
      }

      if (costAborted || interrupted) break;

      // Never auto-set attestation checks (entitlement, costCoverage, hardStop, region, retention, training, tools, context).
      rows.push({
        group: listing.group,
        id: listing.id,
        checks: {},
        roles: {
          lead: {
            kind: 'role',
            passed: rolePassed.lead,
            total: TASKS_PER_ROLE,
            source: TRIAL_SUITE_SOURCE,
            checkedAt,
          },
          coder: {
            kind: 'role',
            passed: rolePassed.coder,
            total: TASKS_PER_ROLE,
            source: TRIAL_SUITE_SOURCE,
            checkedAt,
          },
          reviewer: {
            kind: 'role',
            passed: rolePassed.reviewer,
            total: TASKS_PER_ROLE,
            source: TRIAL_SUITE_SOURCE,
            checkedAt,
          },
        },
      });
    }
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    try {
      rmSync(runDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup of empty disposable trial cwd.
    }
  }

  const groupLabel: Group | 'all' = input.group ?? 'all';
  if (costAborted) {
    return {
      report: {
        mode: 'aggregate',
        demo,
        status: 'stopped',
        reason: 'nonzero-cost',
        group: groupLabel,
        suiteVersion: TRIAL_SUITE_VERSION,
        tasksPerRole: TASKS_PER_ROLE,
        models: rows.length,
        tasksRun,
        steps: totalZeroSteps,
        costZero: false,
        timeouts,
        errors,
        roles: rolesAggregate,
        written: false,
        checksAutoSet: false,
      },
      evidence: null,
    };
  }
  if (interrupted) {
    return {
      report: {
        mode: 'aggregate',
        demo,
        status: 'stopped',
        reason: 'interrupted',
        group: groupLabel,
        suiteVersion: TRIAL_SUITE_VERSION,
        tasksPerRole: TASKS_PER_ROLE,
        models: rows.length,
        tasksRun,
        steps: totalZeroSteps,
        costZero: totalZeroSteps > 0,
        timeouts,
        errors,
        roles: rolesAggregate,
        written: false,
        checksAutoSet: false,
      },
      evidence: null,
    };
  }

  const evidence: TrialEvidenceDocument = {
    version: 1,
    rows,
  };
  const costZero = totalZeroSteps > 0;
  let written = false;
  if (input.out !== undefined && costZero) {
    writeEvidenceAtomic0600(input.out, evidence);
    written = true;
  }

  return {
    report: {
      mode: 'aggregate',
      demo,
      status: 'done',
      reason: 'completed',
      group: groupLabel,
      suiteVersion: TRIAL_SUITE_VERSION,
      tasksPerRole: TASKS_PER_ROLE,
      models: rows.length,
      tasksRun,
      steps: totalZeroSteps,
      costZero,
      timeouts,
      errors,
      roles: rolesAggregate,
      written,
      checksAutoSet: false,
    },
    evidence,
  };
}
