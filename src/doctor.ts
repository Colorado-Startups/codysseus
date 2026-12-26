import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, parse } from 'node:path';
import {
  cleanHttpsUrl,
  cleanRequiredString,
  expectArray,
  expectRecord,
  INVENTORY_GROUPS,
  validInventoryId,
} from '../adapters/public.ts';
import { key, rankingDateNs } from '../adapters/ranking.ts';
import {
  DESKTOP_ENV_OVERRIDES,
  isGlobalSettingsPath,
  isUnsafeAcpGlobalPath,
  OVERRIDE_FILES,
  VERIFIED_VERSIONS,
  verifyPluginDigest,
} from './sandbox.ts';
import { resolveOpenCodeBinary } from './team-run.ts';
import {
  acpGroupTransactions,
  acpProfilesTransaction,
  desktopTransaction,
  stripTrailingDirSyntax,
  TransactionError,
  type KeyInspection,
  type TransactionInspection,
} from './transaction.ts';
import { CHECKS, ROLES, type Group, type Price, type Role } from './types.ts';

export const DEFAULT_WARN_DAYS = 14;
export const MAX_WARN_DAYS = 3650;

export type DoctorStatus = 'pass' | 'warn' | 'fail';

export type DoctorCheckId =
  | 'opencode-version'
  | 'plugin-integrity'
  | 'env-overrides'
  | 'workspace-hygiene'
  | 'acp-dir-hygiene'
  | 'prices-freshness'
  | 'evidence-expiry';

export type DoctorCheck = {
  id: DoctorCheckId;
  status: DoctorStatus;
  code: string;
  details: Record<string, unknown>;
};

export type DoctorReport = {
  mode: 'aggregate';
  status: DoctorStatus;
  warnDays: number;
  summary: {
    total: number;
    pass: number;
    warn: number;
    fail: number;
  };
  checks: DoctorCheck[];
};

export type DoctorInput = {
  workspaces?: readonly string[];
  acpDir?: string;
  prices?: string;
  evidence?: string;
  warnDays?: number;
};

export type DoctorDeps = {
  binary?: string | null;
  env?: NodeJS.ProcessEnv;
  pluginFile?: string;
  readVersion?: (binary: string) => string | null;
  now?: number | bigint;
};

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;
const CONFIG_ENV_PATTERN = /^OPENCODE_[A-Z0-9_]*CONFIG[A-Z0-9_]*$/;
const VERSION_LINE_PATTERN = /^(?:opencode\s+)?v?(\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?)(?:\s.*)?$/i;
const UNSIGNED_DECIMAL = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const DAY_NS = 86_400_000_000_000n;
const MAX_VERSION_FILE_BYTES = 128;

function toNowNs(now: number | bigint): bigint {
  if (typeof now === 'bigint') return now;
  if (!Number.isFinite(now)) return BigInt(Date.now()) * 1_000_000n;
  return BigInt(Math.trunc(now)) * 1_000_000n;
}

export function parseOpenCodeVersion(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const match = VERSION_LINE_PATTERN.exec(trimmed);
    return match !== null ? match[1] : null;
  }
  return null;
}

function defaultReadVersion(binary: string, env: NodeJS.ProcessEnv): string | null {
  const sanitizedEnv: NodeJS.ProcessEnv = {
    OPENCODE_DISABLE_AUTOUPDATE: 'true',
    OPENCODE_DISABLE_MODELS_FETCH: 'true',
  };
  for (const name of ['PATH', 'HOME', 'TMPDIR', 'USERPROFILE'] as const) {
    if (env[name] !== undefined) sanitizedEnv[name] = env[name];
  }

  try {
    const result = spawnSync(binary, ['--version'], {
      encoding: 'utf8',
      timeout: 5_000,
      maxBuffer: 64 * 1024,
      env: sanitizedEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (!result.error && result.status === 0 && typeof result.stdout === 'string') {
      const parsed = parseOpenCodeVersion(result.stdout);
      if (parsed !== null) return parsed;
    }
  } catch {
    // Fall back to sidecar .version file when present.
  }

  try {
    const versionFile = `${binary}.version`;
    const stat = lstatSync(versionFile);
    if (!stat.isSymbolicLink() && stat.isFile() && stat.size <= MAX_VERSION_FILE_BYTES) {
      return parseOpenCodeVersion(readFileSync(versionFile, 'utf8'));
    }
  } catch {
    // No readable sidecar .version file.
  }
  return null;
}

function checkOpenCodeVersion(deps: DoctorDeps, env: NodeJS.ProcessEnv): DoctorCheck {
  let binary: string | null;
  if (deps.binary !== undefined) {
    binary = deps.binary;
  } else {
    try {
      binary = resolveOpenCodeBinary(env);
    } catch {
      binary = null;
    }
  }

  if (binary === null) {
    return {
      id: 'opencode-version',
      status: 'fail',
      code: 'opencode-unavailable',
      details: {
        found: false,
        version: null,
        verified: false,
        verifiedVersions: [...VERIFIED_VERSIONS],
      },
    };
  }

  let version: string | null;
  try {
    version = deps.readVersion !== undefined
      ? deps.readVersion(binary)
      : defaultReadVersion(binary, env);
  } catch {
    version = null;
  }

  const verified = version !== null && VERIFIED_VERSIONS.includes(version);
  if (version === null) {
    return {
      id: 'opencode-version',
      status: 'fail',
      code: 'version-unreadable',
      details: {
        found: true,
        version: null,
        verified: false,
        verifiedVersions: [...VERIFIED_VERSIONS],
      },
    };
  }

  return {
    id: 'opencode-version',
    status: verified ? 'pass' : 'fail',
    code: verified ? 'ok' : 'version-unverified',
    details: {
      found: true,
      version,
      verified,
      verifiedVersions: [...VERIFIED_VERSIONS],
    },
  };
}

function checkPluginIntegrity(pluginFile?: string): DoctorCheck {
  const result = verifyPluginDigest(pluginFile);
  if (result.ok) {
    return {
      id: 'plugin-integrity',
      status: 'pass',
      code: 'ok',
      details: {
        matches: true,
        expectedDigest: result.expected,
        actualDigest: result.actual,
      },
    };
  }
  return {
    id: 'plugin-integrity',
    status: 'fail',
    code: result.reason === 'plugin-unavailable' ? 'plugin-unavailable' : 'plugin-digest-mismatch',
    details: {
      matches: false,
      expectedDigest: result.expected,
      actualDigest: result.actual,
    },
  };
}

function checkEnvOverrides(env: NodeJS.ProcessEnv): DoctorCheck {
  const blockingSet = new Set<string>(DESKTOP_ENV_OVERRIDES);
  const blocking = DESKTOP_ENV_OVERRIDES.filter((name) => env[name] !== undefined).sort();
  const advisory = Object.keys(env)
    .filter((name) => env[name] !== undefined && !blockingSet.has(name) && CONFIG_ENV_PATTERN.test(name))
    .sort();
  const names = [...blocking, ...advisory].sort();

  const status: DoctorStatus = blocking.length > 0 ? 'fail' : advisory.length > 0 ? 'warn' : 'pass';
  const code = blocking.length > 0 ? 'override-conflict' : advisory.length > 0 ? 'config-env-present' : 'ok';

  return {
    id: 'env-overrides',
    status,
    code,
    details: {
      count: names.length,
      blockingCount: blocking.length,
      advisoryCount: advisory.length,
      names,
    },
  };
}

function inspectDirectoryBase(
  target: string,
  acpGlobalCheck: boolean,
): { canonical: string | null; issues: string[] } {
  const issues = new Set<string>();
  if (typeof target !== 'string' || target.length === 0 || CONTROL_CHARS.test(target)) {
    issues.add('invalid-path');
    return { canonical: null, issues: [...issues] };
  }

  const trimmed = stripTrailingDirSyntax(target);
  let direct;
  try {
    direct = lstatSync(trimmed);
  } catch {
    issues.add('missing-or-unreadable');
    return { canonical: null, issues: [...issues] };
  }
  if (direct.isSymbolicLink()) {
    issues.add('symlink');
    return { canonical: null, issues: [...issues] };
  }
  if (!direct.isDirectory()) {
    issues.add('not-directory');
    return { canonical: null, issues: [...issues] };
  }

  let canonical: string;
  try {
    canonical = realpathSync(trimmed);
  } catch {
    issues.add('missing-or-unreadable');
    return { canonical: null, issues: [...issues] };
  }

  let stat;
  try {
    stat = lstatSync(canonical);
  } catch {
    issues.add('missing-or-unreadable');
    return { canonical: null, issues: [...issues] };
  }
  if (stat.isSymbolicLink()) {
    issues.add('symlink');
    return { canonical: null, issues: [...issues] };
  }
  if (!stat.isDirectory()) {
    issues.add('not-directory');
    return { canonical: null, issues: [...issues] };
  }

  if (acpGlobalCheck ? isUnsafeAcpGlobalPath(canonical) : isGlobalSettingsPath(canonical)) {
    issues.add('global-settings-forbidden');
  }
  if (parse(canonical).root === canonical) {
    issues.add('root-or-home-forbidden');
  } else {
    const home = homedir();
    if (home.length > 0) {
      let realHome = home;
      try {
        realHome = realpathSync(home);
      } catch {
        realHome = home;
      }
      if (canonical === home || canonical === realHome) {
        issues.add('root-or-home-forbidden');
      }
    }
  }
  if (typeof process.getuid === 'function' && stat.uid !== process.getuid()) {
    issues.add('owner-mismatch');
  }
  if ((stat.mode & 0o077) !== 0) {
    issues.add('insecure-mode');
  }

  return { canonical, issues: [...issues] };
}

function mapTransactionIssue(error: unknown, unmanagedCode: string): string {
  if (error instanceof TransactionError) {
    if (error.code === 'concurrent-edit') return 'concurrent-edit';
    if (error.code === 'receipt-invalid') return 'receipt-invalid';
    if (error.code === 'unmanaged-target') return unmanagedCode;
  }
  return 'missing-or-unreadable';
}

function checkWorkspaceHygiene(workspaces: readonly string[], hasAcpDir: boolean): DoctorCheck {
  const issueSet = new Set<string>();
  let passed = 0;
  let failed = 0;

  for (const workspace of workspaces) {
    const localIssues = new Set<string>();
    const base = inspectDirectoryBase(workspace, hasAcpDir);
    for (const issue of base.issues) localIssues.add(issue);

    if (base.canonical !== null) {
      let hasOpencodeJson = false;
      for (const name of OVERRIDE_FILES) {
        const candidate = join(base.canonical, name);
        let entryStat;
        try {
          entryStat = lstatSync(candidate);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            localIssues.add('missing-or-unreadable');
          }
          continue;
        }
        if (name !== 'opencode.json' || hasAcpDir) {
          localIssues.add('override-conflict');
        } else if (entryStat.isSymbolicLink() || !entryStat.isFile()) {
          localIssues.add('override-conflict');
        } else {
          hasOpencodeJson = true;
        }
      }

      if (!hasAcpDir) {
        let hasReceiptEntry = false;
        try {
          const receiptStat = lstatSync(join(base.canonical, '.codysseus.json'));
          hasReceiptEntry = true;
          if (receiptStat.isSymbolicLink() || !receiptStat.isFile()) {
            localIssues.add('receipt-invalid');
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            localIssues.add('missing-or-unreadable');
          }
        }
        if (hasOpencodeJson && !hasReceiptEntry) {
          localIssues.add('unmanaged-opencode-json');
        } else if ((hasOpencodeJson || hasReceiptEntry) && !localIssues.has('override-conflict') && !localIssues.has('receipt-invalid')) {
          try {
            desktopTransaction.inspect(base.canonical);
          } catch (error) {
            localIssues.add(mapTransactionIssue(error, 'unmanaged-opencode-json'));
          }
        }
      }

      try {
        lstatSync(join(base.canonical, '.codysseus.lock'));
        localIssues.add('stale-lock');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          localIssues.add('missing-or-unreadable');
        }
      }
    }

    if (localIssues.size > 0) {
      failed += 1;
      for (const issue of localIssues) issueSet.add(issue);
    } else {
      passed += 1;
    }
  }

  const issues = [...issueSet].sort();
  return {
    id: 'workspace-hygiene',
    status: failed > 0 ? 'fail' : 'pass',
    code: failed > 0 ? issues[0] : 'ok',
    details: {
      checked: workspaces.length,
      passed,
      failed,
      issues,
    },
  };
}

function checkAcpDirHygiene(acpDir: string): DoctorCheck {
  const issueSet = new Set<string>();
  const base = inspectDirectoryBase(acpDir, true);
  for (const issue of base.issues) issueSet.add(issue);

  if (base.canonical !== null) {
    for (const name of OVERRIDE_FILES) {
      try {
        lstatSync(join(base.canonical, name));
        issueSet.add('override-conflict');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          issueSet.add('missing-or-unreadable');
        }
      }
    }

    try {
      lstatSync(join(base.canonical, '.codysseus.lock'));
      issueSet.add('stale-lock');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        issueSet.add('missing-or-unreadable');
      }
    }

    const existingProfiles = new Set<Group>();
    for (const group of INVENTORY_GROUPS) {
      const profilePath = join(base.canonical, `acp-${group}.json`);
      let stat;
      try {
        stat = lstatSync(profilePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          issueSet.add('missing-or-unreadable');
        }
        continue;
      }
      if (stat.isSymbolicLink()) {
        issueSet.add('symlink');
        continue;
      }
      if (!stat.isFile()) {
        issueSet.add('override-conflict');
        continue;
      }
      if ((stat.mode & 0o777) !== 0o600) {
        issueSet.add('insecure-profile-mode');
      }
      existingProfiles.add(group);
    }

    let hasCombinedReceiptEntry = false;
    let combinedReceiptReadable = false;
    let combinedInspection: TransactionInspection<Group> | null = null;
    try {
      const combinedStat = lstatSync(join(base.canonical, '.codysseus-acp.json'));
      hasCombinedReceiptEntry = true;
      if (combinedStat.isSymbolicLink() || !combinedStat.isFile()) {
        issueSet.add('receipt-invalid');
      } else {
        combinedReceiptReadable = true;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        issueSet.add('missing-or-unreadable');
      }
    }
    if (combinedReceiptReadable) {
      try {
        combinedInspection = acpProfilesTransaction.inspectKeys(base.canonical);
      } catch (error) {
        issueSet.add(mapTransactionIssue(error, 'unmanaged-acp-profile'));
      }
    }

    const hasGroupReceiptEntry = new Set<Group>();
    const groupInspections: Partial<Record<Group, { undo: boolean; key: KeyInspection }>> = {};
    for (const group of INVENTORY_GROUPS) {
      let groupReceiptReadable = false;
      try {
        const groupStat = lstatSync(join(base.canonical, `.codysseus-acp-${group}.json`));
        hasGroupReceiptEntry.add(group);
        if (groupStat.isSymbolicLink() || !groupStat.isFile()) {
          issueSet.add('receipt-invalid');
        } else {
          groupReceiptReadable = true;
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          issueSet.add('missing-or-unreadable');
        }
      }
      if (groupReceiptReadable) {
        try {
          const insp = acpGroupTransactions[group].inspectKeys(base.canonical);
          const keysMap = insp.keys as Partial<Record<Group, KeyInspection>>;
          const keyState = keysMap[group];
          if (keyState !== undefined) {
            groupInspections[group] = { undo: insp.undo, key: keyState };
          }
        } catch (error) {
          issueSet.add(mapTransactionIssue(error, 'unmanaged-acp-profile'));
        }
      }
    }

    for (const group of INVENTORY_GROUPS) {
      const combinedKey = combinedInspection?.keys[group];
      const groupInsp = groupInspections[group];
      const groupKey = groupInsp?.key;
      const validatedByCombined = combinedKey !== undefined && combinedKey.exists && combinedKey.expectedExists && combinedKey.matches;
      const validatedByGroup = groupKey !== undefined && groupKey.exists && groupKey.expectedExists && groupKey.matches;

      if (combinedInspection !== null && combinedKey !== undefined && !combinedKey.matches) {
        const supersededByGroup = !combinedInspection.undo && !combinedKey.expectedExists && combinedKey.exists && validatedByGroup;
        if (!supersededByGroup) issueSet.add('concurrent-edit');
      }
      if (groupInsp !== undefined && groupKey !== undefined && !groupKey.matches) {
        const supersededByCombined = !groupInsp.undo && !groupKey.expectedExists && groupKey.exists && validatedByCombined;
        if (!supersededByCombined) issueSet.add('concurrent-edit');
      }
      if (existingProfiles.has(group) && !validatedByCombined && !validatedByGroup && !hasCombinedReceiptEntry && !hasGroupReceiptEntry.has(group)) {
        issueSet.add('unmanaged-acp-profile');
      }
    }
  }

  const issues = [...issueSet].sort();
  return {
    id: 'acp-dir-hygiene',
    status: issues.length > 0 ? 'fail' : 'pass',
    code: issues.length > 0 ? issues[0] : 'ok',
    details: {
      checked: 1,
      passed: issues.length === 0 ? 1 : 0,
      failed: issues.length === 0 ? 0 : 1,
      issues,
    },
  };
}

function readJsonSafely(filePath: string): { ok: true; value: unknown } | { ok: false; code: 'file-unreadable' | 'invalid-json' } {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch {
    return { ok: false, code: 'file-unreadable' };
  }
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, code: 'invalid-json' };
  }
}

function checkHttpsNoQueryHash(record: Record<string, unknown>, field: string): void {
  const value = cleanHttpsUrl(record, field);
  const url = new URL(value);
  if (url.search || url.hash || value.includes('?') || value.includes('#')) {
    throw new Error('invalid-url');
  }
}

function inspectRate(record: Record<string, unknown>, field: 'input' | 'output' | 'request'): { unknown: boolean; positive: boolean } {
  if (!(field in record) || record[field] === undefined || record[field] === null) {
    return { unknown: true, positive: false };
  }
  const raw = record[field];
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) throw new Error('invalid-rate');
    return { unknown: false, positive: raw > 0 };
  }
  if (typeof raw === 'string') {
    if (!UNSIGNED_DECIMAL.test(raw)) throw new Error('invalid-rate');
    return { unknown: false, positive: /[1-9]/.test(raw) };
  }
  throw new Error('invalid-rate');
}

function checkPricesFreshness(
  filePath: string,
  nowNs: bigint,
  warnDays: number,
): { check: DoctorCheck; checkedAtNs: bigint | null } {
  const loaded = readJsonSafely(filePath);
  if (!loaded.ok) {
    return {
      check: {
        id: 'prices-freshness',
        status: 'fail',
        code: loaded.code,
        details: { rows: 0, ageDays: null, future: false, stale: false, warnDays },
      },
      checkedAtNs: null,
    };
  }

  let checkedAtNs: bigint;
  let rowCount = 0;
  const kinds: Record<Price['kind'], number> = {
    zero: 0,
    nonzero: 0,
    uncertain: 0,
    conflict: 0,
    incomplete: 0,
  };

  try {
    const root = expectRecord(loaded.value);
    const checkedAt = cleanRequiredString(root, 'checkedAt');
    checkedAtNs = rankingDateNs(checkedAt);
    cleanRequiredString(root, 'scope');
    const rows = expectArray(root.rows);
    const seen = new Set<string>();
    for (const raw of rows) {
      const row = expectRecord(raw);
      if (typeof row.group !== 'string' || !INVENTORY_GROUPS.includes(row.group as Group)) {
        throw new Error('invalid-group');
      }
      if (typeof row.id !== 'string' || !validInventoryId(row.id)) {
        throw new Error('invalid-id');
      }
      const joined = key({ group: row.group as Group, id: row.id });
      if (seen.has(joined)) throw new Error('duplicate-row');
      seen.add(joined);
      checkHttpsNoQueryHash(row, 'source');
      const classification = cleanRequiredString(row, 'classification');
      const stated = classification === 'zero listed text rates'
        ? 'zero'
        : classification === 'nonzero list price'
          ? 'nonzero'
          : classification === 'uncertain'
            ? 'uncertain'
            : null;
      if (stated === null) throw new Error('invalid-classification');
      const input = inspectRate(row, 'input');
      const output = inspectRate(row, 'output');
      const request = inspectRate(row, 'request');
      const derived = input.positive || output.positive || request.positive
        ? 'nonzero'
        : input.unknown || output.unknown
          ? 'uncertain'
          : 'zero';
      let kind: Price['kind'] = derived === stated ? derived : 'conflict';
      if (kind === 'zero' && request.unknown) kind = 'incomplete';
      kinds[kind] += 1;
      rowCount += 1;
    }
  } catch {
    return {
      check: {
        id: 'prices-freshness',
        status: 'fail',
        code: 'invalid-schema',
        details: { rows: 0, ageDays: null, future: false, stale: false, warnDays },
      },
      checkedAtNs: null,
    };
  }

  const future = checkedAtNs > nowNs;
  const ageDays = future ? null : Number((nowNs - checkedAtNs) / DAY_NS);
  const stale = !future && ageDays !== null && ageDays > warnDays;
  const status: DoctorStatus = future ? 'fail' : stale || kinds.incomplete > 0 ? 'warn' : 'pass';
  const code = future ? 'prices-future' : stale ? 'prices-stale' : kinds.incomplete > 0 ? 'prices-incomplete' : 'ok';

  return {
    check: {
      id: 'prices-freshness',
      status,
      code,
      details: {
        rows: rowCount,
        ageDays,
        future,
        stale,
        warnDays,
        kinds,
      },
    },
    checkedAtNs: future ? null : checkedAtNs,
  };
}

function checkEvidenceExpiry(
  filePath: string,
  nowNs: bigint,
  warnDays: number,
  priceCheckedAtNs: bigint | null,
): DoctorCheck {
  const loaded = readJsonSafely(filePath);
  if (!loaded.ok) {
    return {
      id: 'evidence-expiry',
      status: 'fail',
      code: loaded.code,
      details: {
        rows: 0,
        expired: 0,
        expiringSoon: 0,
        missingExpiry: 0,
        missingCheckedAt: 0,
        futureDated: 0,
        staleBeforePrice: 0,
        staleBeforeResult: 0,
        soonestExpiryDays: null,
        warnDays,
      },
    };
  }

  const warnHorizonNs = nowNs + BigInt(warnDays) * DAY_NS;
  let rowsCount = 0;
  let expired = 0;
  let expiringSoon = 0;
  let missingExpiry = 0;
  let missingCheckedAt = 0;
  let futureDated = 0;
  let staleBeforePrice = 0;
  let staleBeforeResult = 0;
  let soonestExpiryDays: number | null = null;

  try {
    const root = expectRecord(loaded.value);
    if (root.version !== 1) throw new Error('invalid-version');
    const rows = expectArray(root.rows);
    const seen = new Set<string>();
    for (const raw of rows) {
      const row = expectRecord(raw);
      if (typeof row.group !== 'string' || !INVENTORY_GROUPS.includes(row.group as Group)) {
        throw new Error('invalid-group');
      }
      if (typeof row.id !== 'string' || !validInventoryId(row.id)) {
        throw new Error('invalid-id');
      }
      const joined = key({ group: row.group as Group, id: row.id });
      if (seen.has(joined)) throw new Error('duplicate-row');
      seen.add(joined);

      if (row.version !== undefined) cleanRequiredString(row, 'version');
      if (row.effort !== undefined) cleanRequiredString(row, 'effort');
      if (row.source !== undefined) checkHttpsNoQueryHash(row, 'source');

      let rowCheckedAtNs: bigint | null = null;
      let rowFuture = false;
      if (row.checkedAt !== undefined) {
        rowCheckedAtNs = rankingDateNs(cleanRequiredString(row, 'checkedAt'));
        if (rowCheckedAtNs > nowNs) rowFuture = true;
      } else {
        missingCheckedAt += 1;
      }

      if (row.checks !== undefined) {
        const checks = expectRecord(row.checks);
        for (const [name, value] of Object.entries(checks)) {
          if (!CHECKS.includes(name as (typeof CHECKS)[number]) || typeof value !== 'boolean') {
            throw new Error('invalid-check');
          }
        }
      }

      let rowStaleBeforeResult = false;
      if (row.roles !== undefined) {
        const roles = expectRecord(row.roles);
        for (const [name, rawResult] of Object.entries(roles)) {
          if (!ROLES.includes(name as Role)) throw new Error('invalid-role');
          const result = expectRecord(rawResult);
          if (result.kind !== 'coding-agent' && result.kind !== 'role' && result.kind !== 'synthetic') {
            throw new Error('invalid-result-kind');
          }
          const { passed, total } = result;
          if (
            typeof passed !== 'number' ||
            typeof total !== 'number' ||
            !Number.isInteger(passed) ||
            !Number.isInteger(total) ||
            passed < 0 ||
            total < 1 ||
            total > 1_000_000 ||
            passed > total
          ) {
            throw new Error('invalid-result-counts');
          }
          checkHttpsNoQueryHash(result, 'source');
          const resultAtNs = rankingDateNs(cleanRequiredString(result, 'checkedAt'));
          if (resultAtNs > nowNs) rowFuture = true;
          if (rowCheckedAtNs !== null && rowCheckedAtNs < resultAtNs) rowStaleBeforeResult = true;
        }
      }

      if (row.expiresAt === undefined) {
        missingExpiry += 1;
      } else {
        const expiresAtNs = rankingDateNs(cleanRequiredString(row, 'expiresAt'));
        if (expiresAtNs <= nowNs) {
          expired += 1;
        } else {
          const daysLeft = Number((expiresAtNs - nowNs) / DAY_NS);
          if (soonestExpiryDays === null || daysLeft < soonestExpiryDays) {
            soonestExpiryDays = daysLeft;
          }
          if (expiresAtNs <= warnHorizonNs) {
            expiringSoon += 1;
          }
        }
      }

      if (rowFuture) futureDated += 1;
      if (rowStaleBeforeResult) staleBeforeResult += 1;
      if (priceCheckedAtNs !== null && rowCheckedAtNs !== null && rowCheckedAtNs < priceCheckedAtNs) {
        staleBeforePrice += 1;
      }
      rowsCount += 1;
    }
  } catch {
    return {
      id: 'evidence-expiry',
      status: 'fail',
      code: 'invalid-schema',
      details: {
        rows: 0,
        expired: 0,
        expiringSoon: 0,
        missingExpiry: 0,
        missingCheckedAt: 0,
        futureDated: 0,
        staleBeforePrice: 0,
        staleBeforeResult: 0,
        soonestExpiryDays: null,
        warnDays,
      },
    };
  }

  let status: DoctorStatus = 'pass';
  let code = 'ok';
  if (expired > 0) {
    status = 'fail';
    code = 'evidence-expired';
  } else if (futureDated > 0) {
    status = 'fail';
    code = 'evidence-future';
  } else if (expiringSoon > 0) {
    status = 'warn';
    code = 'evidence-expiring-soon';
  } else if (staleBeforePrice > 0) {
    status = 'warn';
    code = 'evidence-stale-before-price';
  } else if (staleBeforeResult > 0) {
    status = 'warn';
    code = 'evidence-stale-before-result';
  } else if (missingExpiry > 0 || missingCheckedAt > 0) {
    status = 'warn';
    code = 'evidence-incomplete';
  }

  return {
    id: 'evidence-expiry',
    status,
    code,
    details: {
      rows: rowsCount,
      expired,
      expiringSoon,
      missingExpiry,
      missingCheckedAt,
      futureDated,
      staleBeforePrice,
      staleBeforeResult,
      soonestExpiryDays,
      warnDays,
    },
  };
}

export function runDoctor(input: DoctorInput = {}, deps: DoctorDeps = {}): DoctorReport {
  const env = deps.env ?? process.env;
  const nowNs = toNowNs(deps.now ?? Date.now());
  const warnDays = input.warnDays ?? DEFAULT_WARN_DAYS;
  if (!Number.isSafeInteger(warnDays) || warnDays < 0 || warnDays > MAX_WARN_DAYS) {
    throw new RangeError('invalid warnDays');
  }

  const checks: DoctorCheck[] = [
    checkOpenCodeVersion(deps, env),
    checkPluginIntegrity(deps.pluginFile),
    checkEnvOverrides(env),
  ];

  const hasAcpDir = input.acpDir !== undefined;
  if (input.workspaces !== undefined && input.workspaces.length > 0) {
    checks.push(checkWorkspaceHygiene(input.workspaces, hasAcpDir));
  }
  if (input.acpDir !== undefined) {
    checks.push(checkAcpDirHygiene(input.acpDir));
  }

  let priceCheckedAtNs: bigint | null = null;
  if (input.prices !== undefined) {
    const pricesResult = checkPricesFreshness(input.prices, nowNs, warnDays);
    checks.push(pricesResult.check);
    priceCheckedAtNs = pricesResult.checkedAtNs;
  }
  if (input.evidence !== undefined) {
    checks.push(checkEvidenceExpiry(input.evidence, nowNs, warnDays, priceCheckedAtNs));
  }

  const summary = {
    total: checks.length,
    pass: checks.filter((check) => check.status === 'pass').length,
    warn: checks.filter((check) => check.status === 'warn').length,
    fail: checks.filter((check) => check.status === 'fail').length,
  };
  const status: DoctorStatus = summary.fail > 0 ? 'fail' : summary.warn > 0 ? 'warn' : 'pass';

  return {
    mode: 'aggregate',
    status,
    warnDays,
    summary,
    checks,
  };
}
