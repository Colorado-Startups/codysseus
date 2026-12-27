import { spawnSync } from 'node:child_process';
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
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, parse, resolve } from 'node:path';
import { parseAcp, type Observed, type Snapshot } from '../adapters/acp.ts';
import { INVENTORY_GROUPS, InputError, parseInventory, validInventoryId } from '../adapters/public.ts';
import { isGlobalSettingsPath, isUnsafeAcpGlobalPath } from './sandbox.ts';
import { resolveOpenCodeBinary, TeamRunError } from './team-run.ts';
import { stripTrailingDirSyntax } from './transaction.ts';
import type { Group } from './types.ts';

export const DEFAULT_OBSERVE_TIMEOUT_MS = 15_000;
export const MIN_OBSERVE_TIMEOUT_MS = 1_000;
export const MAX_OBSERVE_TIMEOUT_MS = 60_000;

const MAX_CLI_OUTPUT_BYTES = 4 * 1024 * 1024;
const MANAGED_OUTPUT_MODE = 0o600;
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;
const NOFOLLOW = constants.O_NOFOLLOW ?? 0;
const MACOS_SYSTEM_SYMLINKS = new Set(['/tmp', '/var', '/etc']);

export class ObserveError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(`observe ${code}`);
    this.name = 'ObserveError';
    this.code = code;
  }
}

export type ObserveSource = 'demo' | 'models-file' | 'from-cli';

export type ObserveGroupAggregate = {
  group: Group;
  inventory: number;
  observed: number;
  missing: number;
  withEfforts: number;
  efforts: number;
};

export type ObserveReport = {
  mode: 'aggregate';
  demo: boolean;
  source: ObserveSource;
  groups: ObserveGroupAggregate[];
  totals: {
    inventory: number;
    rawModels: number;
    duplicates: number;
    matched: number;
    excluded: number;
    missing: number;
    withEfforts: number;
    efforts: number;
  };
  written: boolean;
};

export type BuildObservedResult = {
  snapshot: Snapshot;
  rawModels: number;
  duplicates: number;
  excluded: number;
};

export type ObserveInput = {
  inventory: unknown;
  rawModels?: unknown;
  source?: ObserveSource;
  fromCli?: boolean;
  out?: string;
  demo?: boolean;
  timeoutMs?: number;
};

export type ObserveDeps = {
  binary?: string;
  env?: NodeJS.ProcessEnv;
};

export type ObserveRunResult = {
  report: ObserveReport;
  snapshot: Snapshot;
};

type ParsedRawModel = {
  id: string;
  name: string | null;
  efforts: string[];
};

function failObserve(code: string): never {
  throw new ObserveError(code);
}

function failInput(): never {
  throw new InputError();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function firstString(record: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string') return value;
  }
  return undefined;
}

function extractEffortsFromSource(source: unknown, target: string[]): void {
  if (source === undefined || source === null) return;
  if (Array.isArray(source)) {
    for (const item of source) {
      if (typeof item === 'string') {
        target.push(item.trim());
        continue;
      }
      if (!isRecord(item)) failInput();
      const effort = firstString(item, ['id', 'value', 'effort', 'name']);
      if (effort === undefined) failInput();
      target.push(effort.trim());
    }
    return;
  }
  if (isRecord(source)) {
    for (const [key, value] of Object.entries(source)) {
      if (isRecord(value) && (value.disabled === true || value.enabled === false)) {
        continue;
      }
      target.push(key.trim());
    }
    return;
  }
  failInput();
}

function extractRecordDetails(record: Record<string, unknown>): { name: string | null; efforts: string[] } {
  const rawName = firstString(record, ['name', 'label', 'displayName']);
  const name = rawName !== undefined && rawName.trim().length > 0 ? rawName.trim() : null;
  const efforts: string[] = [];
  extractEffortsFromSource(record.efforts, efforts);
  extractEffortsFromSource(record.variants, efforts);
  extractEffortsFromSource(record.reasoningEfforts, efforts);
  if (isRecord(record.options)) {
    extractEffortsFromSource(record.options.variants, efforts);
  }
  return { name, efforts };
}

function parseModelRecord(
  value: unknown,
  defaultProvider?: string,
  defaultModelId?: string,
): ParsedRawModel {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0 || !validInventoryId(trimmed)) failInput();
    return { id: trimmed, name: null, efforts: [] };
  }
  if (!isRecord(value)) failInput();

  const rawProvider = firstString(value, ['providerID', 'providerId', 'provider']) ?? defaultProvider;
  const rawModelId = firstString(value, ['id', 'modelID', 'modelId']) ?? defaultModelId;
  if (rawModelId === undefined || CONTROL_CHARS.test(rawModelId)) failInput();
  const modelId = rawModelId.trim();
  if (modelId.length === 0) failInput();

  let id = modelId;
  if (rawProvider !== undefined) {
    if (CONTROL_CHARS.test(rawProvider)) failInput();
    const provider = rawProvider.trim();
    if (provider.length > 0 && !modelId.startsWith(`${provider}/`)) {
      id = `${provider}/${modelId}`;
    }
  }
  if (!validInventoryId(id)) failInput();

  const { name, efforts } = extractRecordDetails(value);
  return { id, name, efforts };
}

function parseProviderModels(
  providerKey: string,
  providerValue: unknown,
  out: ParsedRawModel[],
): void {
  if (!isRecord(providerValue) || !hasOwn(providerValue, 'models')) failInput();
  const rawProviderId = firstString(providerValue, ['id']);
  if (rawProviderId !== undefined && CONTROL_CHARS.test(rawProviderId)) failInput();
  const defaultProvider =
    rawProviderId !== undefined && rawProviderId.trim().length > 0
      ? rawProviderId.trim()
      : providerKey;

  const models = providerValue.models;
  if (Array.isArray(models)) {
    for (const item of models) {
      out.push(parseModelRecord(item, defaultProvider));
    }
    return;
  }
  if (isRecord(models)) {
    for (const [modelKey, modelValue] of Object.entries(models)) {
      out.push(parseModelRecord(modelValue, defaultProvider, modelKey));
    }
    return;
  }
  failInput();
}

function parseBalancedJsonObject(lines: readonly string[], startIndex: number): { value: unknown; nextIndex: number } {
  let depth = 0;
  let inString = false;
  let escaped = false;
  let started = false;
  const collected: string[] = [];

  for (let i = startIndex; i < lines.length; i += 1) {
    const line = lines[i];
    collected.push(line);
    for (let j = 0; j < line.length; j += 1) {
      const ch = line[j];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
        started = true;
      } else if (ch === '}') {
        depth -= 1;
        if (started && depth === 0) {
          const text = collected.join('\n');
          let parsed: unknown;
          try {
            parsed = JSON.parse(text) as unknown;
          } catch {
            failInput();
          }
          if (!isRecord(parsed)) failInput();
          return { value: parsed, nextIndex: i + 1 };
        }
      }
    }
  }
  failInput();
}

function parseModelsText(rawText: string): ParsedRawModel[] {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) return [];
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed) as unknown;
    } catch {
      failInput();
    }
    return parseRawObservedModels(parsed);
  }

  const lines = rawText.split(/\r?\n/);
  const out: ParsedRawModel[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (line.length === 0) {
      index += 1;
      continue;
    }
    if (!validInventoryId(line)) failInput();
    let name: string | null = null;
    let efforts: string[] = [];
    let nextIndex = index + 1;

    while (nextIndex < lines.length && lines[nextIndex].trim().length === 0) {
      nextIndex += 1;
    }
    if (nextIndex < lines.length && lines[nextIndex].trim().startsWith('{')) {
      const block = parseBalancedJsonObject(lines, nextIndex);
      const details = extractRecordDetails(block.value as Record<string, unknown>);
      name = details.name;
      efforts = details.efforts;
      nextIndex = block.nextIndex;
    }

    out.push({ id: line, name, efforts });
    index = nextIndex;
  }
  return out;
}

function parseRawObservedModels(rawModels: unknown): ParsedRawModel[] {
  if (typeof rawModels === 'string') return parseModelsText(rawModels);
  if (Array.isArray(rawModels)) {
    return rawModels.map((entry) => parseModelRecord(entry));
  }
  if (!isRecord(rawModels)) failInput();

  if (hasOwn(rawModels, 'version') && rawModels.version !== 1) failInput();

  // Existing ACP snapshot: { version: 1, groups: { ... } }
  if (hasOwn(rawModels, 'version') && hasOwn(rawModels, 'groups')) {
    if (!isRecord(rawModels.groups)) failInput();
    const out: ParsedRawModel[] = [];
    for (const [groupName, groupValue] of Object.entries(rawModels.groups)) {
      if (!INVENTORY_GROUPS.includes(groupName as Group)) failInput();
      if (!Array.isArray(groupValue)) failInput();
      for (const entry of groupValue) {
        out.push(parseModelRecord(entry));
      }
    }
    return out;
  }

  // Wrapped array: { models: [...] } or { data: [...] }
  if (hasOwn(rawModels, 'models') && Array.isArray(rawModels.models)) {
    return rawModels.models.map((entry) => parseModelRecord(entry));
  }
  if (hasOwn(rawModels, 'data') && Array.isArray(rawModels.data)) {
    return rawModels.data.map((entry) => parseModelRecord(entry));
  }

  // OpenCode config shape: { providers: { [key]: { id?, name?, models: ... } } }
  if (hasOwn(rawModels, 'providers') && isRecord(rawModels.providers)) {
    const out: ParsedRawModel[] = [];
    for (const [providerKey, providerValue] of Object.entries(rawModels.providers)) {
      parseProviderModels(providerKey, providerValue, out);
    }
    return out;
  }

  // OpenCode models.json provider map: {} or { [providerKey]: { id?, name?, models: ... } }
  const entries = Object.entries(rawModels);
  if (entries.length === 0) return [];
  const out: ParsedRawModel[] = [];
  for (const [providerKey, providerValue] of entries) {
    parseProviderModels(providerKey, providerValue, out);
  }
  return out;
}

export function buildObservedSnapshotDetailed(
  inventory: unknown,
  rawModels: unknown,
): BuildObservedResult {
  const listings = parseInventory(inventory);
  const parsed = parseRawObservedModels(rawModels);
  const inventoryIds = new Set(listings.map((listing) => listing.id));

  const byId = new Map<string, { name: string | null; efforts: string[]; effortSet: Set<string> }>();
  let duplicates = 0;
  for (const entry of parsed) {
    const existing = byId.get(entry.id);
    if (existing !== undefined) {
      duplicates += 1;
      const isCustomName = entry.name !== null && entry.name !== entry.id;
      const existingCustom = existing.name !== null && existing.name !== entry.id;
      if (!existingCustom && isCustomName) {
        existing.name = entry.name;
      } else if (existing.name === null && entry.name !== null) {
        existing.name = entry.name;
      }
      for (const effort of entry.efforts) {
        if (!existing.effortSet.has(effort)) {
          existing.effortSet.add(effort);
          existing.efforts.push(effort);
        }
      }
      continue;
    }
    const effortSet = new Set<string>();
    const efforts: string[] = [];
    for (const effort of entry.efforts) {
      if (!effortSet.has(effort)) {
        effortSet.add(effort);
        efforts.push(effort);
      }
    }
    byId.set(entry.id, { name: entry.name, efforts, effortSet });
  }

  const rawCount = byId.size;
  let excluded = 0;
  for (const id of byId.keys()) {
    if (!inventoryIds.has(id)) excluded += 1;
  }

  const groups = {} as Record<Group, Observed[]>;
  for (const group of INVENTORY_GROUPS) {
    const entries: Observed[] = [];
    for (const listing of listings) {
      if (listing.group !== group) continue;
      const merged = byId.get(listing.id);
      if (merged === undefined) continue;
      const name = merged.name ?? listing.id;
      if (name.trim().length === 0 || CONTROL_CHARS.test(name)) failInput();
      const efforts: string[] = [];
      for (const effort of merged.efforts) {
        if (effort.trim().length === 0 || CONTROL_CHARS.test(effort)) failInput();
        efforts.push(effort);
      }
      entries.push({ id: listing.id, name, efforts });
    }
    groups[group] = entries;
  }

  const snapshot = parseAcp({ version: 1, groups });
  return {
    snapshot,
    rawModels: rawCount,
    duplicates,
    excluded,
  };
}

export function buildObservedSnapshot(inventory: unknown, rawModels: unknown): Snapshot {
  return buildObservedSnapshotDetailed(inventory, rawModels).snapshot;
}

function isUnsafeGlobalPath(targetPath: string): boolean {
  return isGlobalSettingsPath(targetPath) || isUnsafeAcpGlobalPath(targetPath);
}

export type OutputErrorCode =
  | 'invalid-out'
  | 'unsafe-out'
  | 'symlink-forbidden'
  | 'insecure-parent'
  | 'write-failed';

function checkExistingTarget(
  targetPath: string,
  fail: (code: OutputErrorCode) => never,
): void {
  let existing;
  try {
    existing = lstatSync(targetPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    fail('invalid-out');
  }
  if (existing.isSymbolicLink()) fail('symlink-forbidden');
  if (!existing.isFile() || existing.nlink !== 1) fail('invalid-out');
  if (typeof process.getuid === 'function' && existing.uid !== process.getuid()) {
    fail('invalid-out');
  }
}

export function validateManagedOutputPath(
  outPath: string,
  fail: (code: OutputErrorCode) => never,
): { parent: string; target: string } {
  if (typeof outPath !== 'string' || outPath.trim().length === 0 || CONTROL_CHARS.test(outPath)) {
    fail('invalid-out');
  }
  if (outPath.endsWith('/') || outPath.endsWith('\\')) fail('invalid-out');
  const resolved = resolve(outPath);
  const rawParent = dirname(resolved);
  const fileName = basename(resolved);
  if (fileName.length === 0 || fileName === '.' || fileName === '..') fail('invalid-out');
  if (isUnsafeGlobalPath(resolved) || isUnsafeGlobalPath(rawParent)) fail('unsafe-out');

  const trimmedParent = stripTrailingDirSyntax(rawParent);
  let parentStat;
  try {
    parentStat = lstatSync(trimmedParent);
  } catch {
    fail('invalid-out');
  }
  if (parentStat.isSymbolicLink()) fail('symlink-forbidden');
  if (!parentStat.isDirectory()) fail('invalid-out');

  let current = trimmedParent;
  for (;;) {
    const skipMacAlias = process.platform === 'darwin' && MACOS_SYSTEM_SYMLINKS.has(current);
    if (!skipMacAlias) {
      let ancestorStat;
      try {
        ancestorStat = lstatSync(current);
      } catch {
        fail('invalid-out');
      }
      if (ancestorStat.isSymbolicLink()) fail('symlink-forbidden');
    }
    const next = dirname(current);
    if (next === current) break;
    current = next;
  }

  let canonicalParent: string;
  try {
    canonicalParent = realpathSync(trimmedParent);
  } catch {
    fail('invalid-out');
  }
  let canonicalStat;
  try {
    canonicalStat = lstatSync(canonicalParent);
  } catch {
    fail('invalid-out');
  }
  if (canonicalStat.isSymbolicLink()) fail('symlink-forbidden');
  if (!canonicalStat.isDirectory()) fail('invalid-out');

  const target = join(canonicalParent, fileName);
  if (isUnsafeGlobalPath(canonicalParent) || isUnsafeGlobalPath(target)) fail('unsafe-out');

  if (parse(canonicalParent).root === canonicalParent) fail('insecure-parent');
  const home = homedir();
  if (home.length > 0) {
    let realHome = home;
    try {
      realHome = realpathSync(home);
    } catch {
      realHome = home;
    }
    if (canonicalParent === home || canonicalParent === realHome) fail('insecure-parent');
  }
  if (typeof process.getuid === 'function' && canonicalStat.uid !== process.getuid()) {
    fail('insecure-parent');
  }
  if (process.platform !== 'win32' && (canonicalStat.mode & 0o077) !== 0) {
    fail('insecure-parent');
  }

  checkExistingTarget(join(trimmedParent, fileName), fail);
  checkExistingTarget(target, fail);

  return { parent: canonicalParent, target };
}

export function validateObserveOutputPath(outPath: string): { parent: string; target: string } {
  return validateManagedOutputPath(outPath, failObserve);
}

function closeBestEffort(fd: number): void {
  try {
    closeSync(fd);
  } catch {
    // Original filesystem failure takes precedence.
  }
}

export function writeJsonAtomic0600(
  outPath: string,
  value: unknown,
  tempPrefix: string,
  fail: (code: OutputErrorCode) => never,
): void {
  const { parent, target } = validateManagedOutputPath(outPath, fail);
  const bytes = Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
  const temporary = join(parent, `.codysseus-${tempPrefix}-${randomBytes(8).toString('hex')}.tmp`);
  let created = false;
  let fd: number | null = null;
  let raised = false;
  const raise = (code: OutputErrorCode): never => {
    raised = true;
    fail(code);
  };
  try {
    fd = openSync(
      temporary,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | NOFOLLOW,
      MANAGED_OUTPUT_MODE,
    );
    created = true;
    fchmodSync(fd, MANAGED_OUTPUT_MODE);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) raise('write-failed');
    if (process.platform !== 'win32' && (stat.mode & 0o777) !== MANAGED_OUTPUT_MODE) {
      raise('write-failed');
    }
    let offset = 0;
    while (offset < bytes.length) {
      offset += writeSync(fd, bytes, offset, bytes.length - offset);
    }
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    const rechecked = validateManagedOutputPath(outPath, raise);
    if (rechecked.parent !== parent || rechecked.target !== target) {
      raise('write-failed');
    }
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
    if (raised) throw error;
    fail('write-failed');
  }
}

export function writeObservedSnapshotAtomic0600(outPath: string, snapshot: Snapshot): void {
  const validated = parseAcp(snapshot);
  writeJsonAtomic0600(outPath, validated, 'observe', failObserve);
}

function buildIsolatedObserveEnv(baseEnv: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(baseEnv)) {
    if (value === undefined) continue;
    if (name.startsWith('CODYSSEUS_')) continue;
    if (name.startsWith('OPENCODE_') && name.includes('CONFIG')) continue;
    env[name] = value;
  }
  env.OPENCODE_DISABLE_AUTOUPDATE = 'true';
  env.OPENCODE_DISABLE_MODELS_FETCH = 'true';
  return env;
}

export function dumpOpenCodeModelsFromCli(
  deps: ObserveDeps = {},
  timeoutMs = DEFAULT_OBSERVE_TIMEOUT_MS,
): string {
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < MIN_OBSERVE_TIMEOUT_MS ||
    timeoutMs > MAX_OBSERVE_TIMEOUT_MS
  ) {
    failObserve('invalid-timeout');
  }
  const baseEnv = deps.env ?? process.env;
  let binary: string;
  if (deps.binary !== undefined) {
    binary = deps.binary;
  } else {
    try {
      binary = resolveOpenCodeBinary(baseEnv);
    } catch (error) {
      if (error instanceof TeamRunError && error.code === 'opencode-unavailable') {
        failObserve('opencode-unavailable');
      }
      failObserve('cli-failed');
    }
  }

  const runDir = mkdtempSync(join(tmpdir(), 'codysseus-observe-'));
  try {
    chmodSync(runDir, 0o700);
  } catch {
    // Best-effort hardening on platforms supporting POSIX chmod.
  }

  try {
    const result = spawnSync(binary, ['models', '--standalone'], {
      cwd: runDir,
      shell: false,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: MAX_CLI_OUTPUT_BYTES,
      env: buildIsolatedObserveEnv(baseEnv),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (result.error) {
      const code = (result.error as NodeJS.ErrnoException).code;
      if (code === 'ETIMEDOUT') failObserve('cli-timeout');
      if (code === 'ENOBUFS') failObserve('cli-output-limit');
      failObserve('cli-failed');
    }
    if (result.status !== 0 || typeof result.stdout !== 'string') {
      failObserve('cli-failed');
    }
    return result.stdout;
  } finally {
    try {
      rmSync(runDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup of empty disposable cwd.
    }
  }
}

export function buildDemoObservedModels(): unknown {
  return [
    {
      providerID: 'example-vendor',
      id: 'example-model',
      name: 'Example Vendor / Example Model',
      variants: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }],
    },
    {
      providerID: 'example-vendor',
      id: 'public/model:2.0',
      name: 'Example Vendor / Public Model',
      variants: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }],
    },
    {
      providerID: 'example-vendor',
      id: 'included-model:3.0',
      name: 'Example Vendor / Included Model',
      variants: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }],
    },
  ];
}

export function runObserve(input: ObserveInput, deps: ObserveDeps = {}): ObserveRunResult {
  if (input.out !== undefined) {
    validateObserveOutputPath(input.out);
  }
  const demo = input.demo === true;
  const fromCli = input.fromCli === true;
  if (fromCli && input.rawModels !== undefined) failObserve('invalid-input');
  if (!fromCli && input.rawModels === undefined) failInput();

  const source: ObserveSource = input.source ?? (demo ? 'demo' : fromCli ? 'from-cli' : 'models-file');
  const rawModels = fromCli
    ? dumpOpenCodeModelsFromCli(deps, input.timeoutMs)
    : input.rawModels;

  const listings = parseInventory(input.inventory);
  const detailed = buildObservedSnapshotDetailed(input.inventory, rawModels);

  let written = false;
  if (input.out !== undefined) {
    writeObservedSnapshotAtomic0600(input.out, detailed.snapshot);
    written = true;
  }

  let totalInventory = 0;
  let totalMatched = 0;
  let totalMissing = 0;
  let totalWithEfforts = 0;
  let totalEfforts = 0;

  const groups: ObserveGroupAggregate[] = INVENTORY_GROUPS.map((group) => {
    const inventoryCount = listings.filter((listing) => listing.group === group).length;
    const entries = detailed.snapshot.groups[group];
    const observedCount = entries.length;
    const missingCount = inventoryCount - observedCount;
    const withEffortsCount = entries.filter((entry) => entry.efforts.length > 0).length;
    const effortCount = entries.reduce((sum, entry) => sum + entry.efforts.length, 0);

    totalInventory += inventoryCount;
    totalMatched += observedCount;
    totalMissing += missingCount;
    totalWithEfforts += withEffortsCount;
    totalEfforts += effortCount;

    return {
      group,
      inventory: inventoryCount,
      observed: observedCount,
      missing: missingCount,
      withEfforts: withEffortsCount,
      efforts: effortCount,
    };
  });

  return {
    report: {
      mode: 'aggregate',
      demo,
      source,
      groups,
      totals: {
        inventory: totalInventory,
        rawModels: detailed.rawModels,
        duplicates: detailed.duplicates,
        matched: totalMatched,
        excluded: detailed.excluded,
        missing: totalMissing,
        withEfforts: totalWithEfforts,
        efforts: totalEfforts,
      },
      written,
    },
    snapshot: detailed.snapshot,
  };
}
