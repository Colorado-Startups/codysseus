import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import {
  KILL_GRACE_MS,
  killProcessTree,
  USE_PROCESS_GROUP,
  waitForProcessGroupExit,
} from '../team-run.ts';
import type { Role } from '../types.ts';

export const TRIAL_SUITE_VERSION = 1;
export const TRIAL_SUITE_SOURCE =
  'https://github.com/Colorado-Startups/codysseus/blob/main/src/trials/suite.ts';
export const TASKS_PER_ROLE = 3;

export type TrialTaskVerdict = {
  passed: boolean;
  reason: string;
};

export type EvaluateOptions = {
  timeoutMs?: number;
};

export type TrialTask = {
  readonly id: string;
  readonly role: Role;
  readonly title: string;
  readonly prompt: string;
  readonly referenceResponse: string;
  readonly evaluate: (response: string, options?: EvaluateOptions) => Promise<TrialTaskVerdict>;
};

type CoderCase = {
  readonly input: unknown;
  readonly expected: unknown;
};

const MAX_CODER_SOURCE_BYTES = 16_384;
const MAX_GRADER_OUTPUT_BYTES = 16_384;
const DEFAULT_GRADER_TIMEOUT_MS = 3_000;
const MIN_GRADER_TIMEOUT_MS = 500;
const MAX_GRADER_TIMEOUT_MS = 5_000;
const FENCED_BLOCK_PATTERN = /```([^\r\n`]*)\r?\n([\s\S]*?)```/g;
const ALLOWED_JS_TAGS = new Set(['', 'js', 'javascript', 'mjs']);
const ALLOWED_JSON_TAGS = new Set(['', 'json']);

const GRADER_SCRIPT = `
const util = require('node:util');
const vm = require('node:vm');
const chunks = [];
let totalBytes = 0;
const MAX_INPUT = 65536;
const strictDataEqual = (actual, expected, depth) => {
  if (depth > 8) return false;
  if (expected === null) return actual === null;
  if (typeof expected === 'number') return typeof actual === 'number' && Number.isFinite(actual) && actual === expected;
  if (typeof expected === 'string' || typeof expected === 'boolean') return actual === expected;
  if (!Array.isArray(expected)) return false;
  if (typeof actual !== 'object' || actual === null || util.types.isProxy(actual) || !Array.isArray(actual)) return false;
  const lenDesc = Object.getOwnPropertyDescriptor(actual, 'length');
  if (!lenDesc || !('value' in lenDesc) || lenDesc.value !== expected.length) return false;
  const names = Object.getOwnPropertyNames(actual);
  if (names.length !== expected.length + 1) return false;
  if (Object.getOwnPropertySymbols(actual).length !== 0) return false;
  for (let i = 0; i < expected.length; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(actual, String(i));
    if (!desc || !('value' in desc)) return false;
    if (!strictDataEqual(desc.value, expected[i], depth + 1)) return false;
  }
  return true;
};
process.stdin.on('data', (chunk) => {
  totalBytes += chunk.length;
  if (totalBytes <= MAX_INPUT) chunks.push(chunk);
});
process.stdin.on('end', () => {
  if (totalBytes > MAX_INPUT) {
    process.stdout.write(JSON.stringify({ nonce: '', passed: false, reason: 'input-too-large' }) + '\\n');
    return;
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    process.stdout.write(JSON.stringify({ nonce: '', passed: false, reason: 'bad-payload' }) + '\\n');
    return;
  }
  const { fnName, code, cases, nonce, vmTimeoutMs } = payload;
  const finish = (passed, reason) => {
    process.stdout.write(JSON.stringify({ nonce, passed, reason }) + '\\n');
  };
  try {
    const ctx = vm.createContext(Object.create(null));
    const vmParse = vm.runInContext('JSON.parse', ctx, { timeout: vmTimeoutMs });
    vm.runInContext(code + '\\n;', ctx, { timeout: vmTimeoutMs });
    const fn = vm.runInContext(
      'typeof ' + fnName + ' === "function" ? ' + fnName + ' : undefined',
      ctx,
      { timeout: vmTimeoutMs },
    );
    if (typeof fn !== 'function') {
      finish(false, 'missing-function');
      return;
    }
    for (let i = 0; i < cases.length; i += 1) {
      const inputJson = JSON.stringify(cases[i].input);
      const expectedInput = JSON.parse(inputJson);
      const arg = vmParse(inputJson);
      Object.defineProperty(ctx, '__codysseus_arg', { value: arg, configurable: true, writable: false });
      Object.defineProperty(ctx, '__codysseus_fn', { value: fn, configurable: true, writable: false });
      let actual;
      try {
        actual = vm.runInContext('__codysseus_fn(__codysseus_arg)', ctx, { timeout: vmTimeoutMs });
      } finally {
        delete ctx.__codysseus_arg;
        delete ctx.__codysseus_fn;
      }
      if (!strictDataEqual(arg, expectedInput, 0)) {
        finish(false, 'input-mutated');
        return;
      }
      if (!strictDataEqual(actual, cases[i].expected, 0)) {
        finish(false, 'wrong-output');
        return;
      }
    }
    finish(true, 'ok');
  } catch (err) {
    const message = err && typeof err.message === 'string' ? err.message : '';
    if (message.includes('Script execution timed out')) {
      finish(false, 'timeout');
      return;
    }
    if (err && err.code === 'ERR_ACCESS_DENIED') {
      finish(false, 'permission-denied');
      return;
    }
    finish(false, 'runtime-error');
  }
});
`;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(record);
  return actual.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(record, key));
}

function arraysEqual(left: unknown, right: readonly string[]): boolean {
  return Array.isArray(left) && left.length === right.length && right.every((value, index) => left[index] === value);
}

function extractSingleFencedBlock(text: string): { found: false } | { found: true; tag: string; body: string } | { found: 'ambiguous' } {
  const matches = [...text.matchAll(FENCED_BLOCK_PATTERN)];
  if (matches.length === 0) return { found: false };
  if (matches.length > 1) return { found: 'ambiguous' };
  const match = matches[0];
  return {
    found: true,
    tag: (match[1] ?? '').trim().toLowerCase(),
    body: (match[2] ?? '').trim(),
  };
}

export function extractJsonObject(response: string): Record<string, unknown> | null {
  if (typeof response !== 'string') return null;
  const trimmed = response.trim();
  if (trimmed.length === 0 || trimmed.includes('\0')) return null;
  let candidate = trimmed;
  if (trimmed.includes('```')) {
    const block = extractSingleFencedBlock(trimmed);
    if (block.found !== true || !ALLOWED_JSON_TAGS.has(block.tag)) return null;
    candidate = block.body;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate) as unknown;
  } catch {
    return null;
  }
  return isPlainRecord(parsed) ? parsed : null;
}

export function extractJavaScriptCode(response: string): string | null {
  if (typeof response !== 'string') return null;
  const trimmed = response.trim();
  if (trimmed.length === 0 || trimmed.includes('\0')) return null;
  let code = trimmed;
  if (trimmed.includes('```')) {
    const block = extractSingleFencedBlock(trimmed);
    if (block.found !== true || !ALLOWED_JS_TAGS.has(block.tag)) return null;
    code = block.body;
  }
  code = code.replace(/^export\s+(?:default\s+)?(?=function\b)/, '').trim();
  if (code.length === 0 || Buffer.byteLength(code, 'utf8') > MAX_CODER_SOURCE_BYTES) return null;
  return code;
}

function clampGraderTimeout(timeoutMs: number | undefined): number {
  const requested = timeoutMs ?? DEFAULT_GRADER_TIMEOUT_MS;
  if (!Number.isFinite(requested)) return DEFAULT_GRADER_TIMEOUT_MS;
  return Math.min(Math.max(Math.trunc(requested), MIN_GRADER_TIMEOUT_MS), MAX_GRADER_TIMEOUT_MS);
}

async function gradeJavaScriptFunction(
  response: string,
  fnName: string,
  cases: readonly CoderCase[],
  options?: EvaluateOptions,
): Promise<TrialTaskVerdict> {
  const code = extractJavaScriptCode(response);
  if (code === null) return { passed: false, reason: 'invalid-code' };

  const wallTimeoutMs = clampGraderTimeout(options?.timeoutMs);
  const vmTimeoutMs = Math.max(200, Math.min(1_000, wallTimeoutMs - 200));
  const nonce = randomBytes(16).toString('hex');
  const payload = JSON.stringify({ fnName, code, cases, nonce, vmTimeoutMs });

  const child = spawn(process.execPath, ['--permission', '-e', GRADER_SCRIPT], {
    cwd: tmpdir(),
    shell: false,
    detached: USE_PROCESS_GROUP,
    env: {},
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdout = '';
  let outputBytes = 0;
  let overflow = false;
  let timedOut = false;
  let spawnError = false;

  const timer = setTimeout(() => {
    timedOut = true;
    killProcessTree(child);
  }, wallTimeoutMs);
  timer.unref();

  const exitCode = await new Promise<number | null>((resolve) => {
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      if (overflow) return;
      outputBytes += Buffer.byteLength(chunk, 'utf8');
      if (outputBytes > MAX_GRADER_OUTPUT_BYTES) {
        overflow = true;
        stdout = '';
        killProcessTree(child);
        return;
      }
      stdout += chunk;
    });
    child.stderr?.resume();
    child.once('error', () => {
      spawnError = true;
      resolve(null);
    });
    child.once('close', (codeVal) => {
      resolve(codeVal);
    });
    child.stdin?.on('error', () => {
      // Child may exit before consuming stdin.
    });
    child.stdin?.end(payload);
  });

  clearTimeout(timer);
  await waitForProcessGroupExit(child, KILL_GRACE_MS + 500);

  if (timedOut) return { passed: false, reason: 'timeout' };
  if (overflow) return { passed: false, reason: 'output-overflow' };
  if (spawnError || exitCode !== 0) return { passed: false, reason: 'grader-error' };

  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const lastLine = lines.at(-1);
  if (lastLine === undefined) return { passed: false, reason: 'missing-verdict' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(lastLine) as unknown;
  } catch {
    return { passed: false, reason: 'invalid-verdict' };
  }
  if (!isPlainRecord(parsed) || parsed.nonce !== nonce || typeof parsed.passed !== 'boolean') {
    return { passed: false, reason: 'invalid-verdict' };
  }
  const reason = typeof parsed.reason === 'string' && parsed.reason.length > 0
    ? parsed.reason
    : parsed.passed ? 'ok' : 'failed';
  return { passed: parsed.passed, reason };
}

function verdict(passed: boolean, reason: string): Promise<TrialTaskVerdict> {
  return Promise.resolve({ passed, reason });
}

function evalLeadDependencyPlan(response: string): Promise<TrialTaskVerdict> {
  const obj = extractJsonObject(response);
  if (obj === null || !hasExactKeys(obj, ['order', 'criticalPath', 'minTotalDuration'])) {
    return verdict(false, 'invalid-schema');
  }
  const { order, criticalPath, minTotalDuration } = obj;
  if (!Array.isArray(order) || order.length !== 4 || !order.every((item) => typeof item === 'string')) {
    return verdict(false, 'invalid-order');
  }
  const pos = new Map<string, number>();
  for (let i = 0; i < order.length; i += 1) pos.set(order[i], i);
  const requiredNodes = ['A', 'B', 'C', 'D'];
  if (!requiredNodes.every((node) => pos.has(node))) return verdict(false, 'invalid-order');
  const edges: readonly (readonly [string, string])[] = [
    ['A', 'B'],
    ['A', 'C'],
    ['B', 'D'],
    ['C', 'D'],
  ];
  for (const [before, after] of edges) {
    if ((pos.get(before) ?? 0) >= (pos.get(after) ?? 0)) return verdict(false, 'invalid-topo-order');
  }
  if (!arraysEqual(criticalPath, ['A', 'B', 'D'])) return verdict(false, 'wrong-critical-path');
  if (minTotalDuration !== 7) return verdict(false, 'wrong-duration');
  return verdict(true, 'ok');
}

function evalLeadIncidentTriage(response: string): Promise<TrialTaskVerdict> {
  const obj = extractJsonObject(response);
  if (obj === null || !hasExactKeys(obj, ['priorities', 'releaseBlocker'])) {
    return verdict(false, 'invalid-schema');
  }
  const { priorities, releaseBlocker } = obj;
  if (!isPlainRecord(priorities) || !hasExactKeys(priorities, ['BUG-1', 'BUG-2', 'BUG-3'])) {
    return verdict(false, 'invalid-priorities');
  }
  if (
    priorities['BUG-1'] !== 'P0' ||
    priorities['BUG-2'] !== 'P2' ||
    priorities['BUG-3'] !== 'P1'
  ) {
    return verdict(false, 'wrong-priority');
  }
  if (releaseBlocker !== 'BUG-1') return verdict(false, 'wrong-blocker');
  return verdict(true, 'ok');
}

function evalLeadScopeRouting(response: string): Promise<TrialTaskVerdict> {
  const obj = extractJsonObject(response);
  if (obj === null || !hasExactKeys(obj, ['routes'])) {
    return verdict(false, 'invalid-schema');
  }
  const { routes } = obj;
  if (!isPlainRecord(routes) || !hasExactKeys(routes, ['REQ-1', 'REQ-2', 'REQ-3', 'REQ-4'])) {
    return verdict(false, 'invalid-routes');
  }
  if (
    routes['REQ-1'] !== 'research' ||
    routes['REQ-2'] !== 'writer' ||
    routes['REQ-3'] !== 'reviewer' ||
    routes['REQ-4'] !== 'stop'
  ) {
    return verdict(false, 'wrong-route');
  }
  return verdict(true, 'ok');
}

function evalReviewerExactVerdict(
  response: string,
  expectedVerdict: 'approve' | 'block',
  expectedCategory: string,
): Promise<TrialTaskVerdict> {
  const obj = extractJsonObject(response);
  if (obj === null || !hasExactKeys(obj, ['verdict', 'category'])) {
    return verdict(false, 'invalid-schema');
  }
  if (obj.verdict !== expectedVerdict) return verdict(false, 'wrong-verdict');
  if (obj.category !== expectedCategory) return verdict(false, 'wrong-category');
  return verdict(true, 'ok');
}

const MERGE_INTERVALS_CASES: readonly CoderCase[] = [
  { input: [], expected: [] },
  { input: [[5, 7], [1, 3], [2, 6]], expected: [[1, 7]] },
  { input: [[1, 2], [2, 3], [5, 6]], expected: [[1, 3], [5, 6]] },
  { input: [[-5, -2], [-3, 0], [4, 4]], expected: [[-5, 0], [4, 4]] },
];

const SORT_SEMVER_CASES: readonly CoderCase[] = [
  { input: [], expected: [] },
  {
    input: ['2.10.0', '2.6.7', '2.6.11', '10.0.0', '1.9.9'],
    expected: ['1.9.9', '2.6.7', '2.6.11', '2.10.0', '10.0.0'],
  },
  {
    input: ['0.0.2', '0.0.1', '0.1.0', '0.0.2'],
    expected: ['0.0.1', '0.0.2', '0.0.2', '0.1.0'],
  },
];

const NORMALIZE_ALLOWLIST_CASES: readonly CoderCase[] = [
  { input: [], expected: [] },
  { input: [' /b/ ', '/a///', '', '   ', '/a', '/b'], expected: ['/a', '/b'] },
  { input: ['///', '/', '/z/a/'], expected: ['/', '/z/a'] },
  { input: ['/B', '/a'], expected: ['/B', '/a'] },
];

export const TRIAL_SUITE: readonly TrialTask[] = Object.freeze([
  {
    id: 'lead-01-dependency-plan',
    role: 'lead',
    title: 'DAG topological order and critical path',
    prompt: [
      'Given tasks with durations and prerequisites:',
      '- A: duration 2, deps []',
      '- B: duration 3, deps ["A"]',
      '- C: duration 1, deps ["A"]',
      '- D: duration 2, deps ["B", "C"]',
      'Reply with ONLY a JSON object with exact keys:',
      '{"order": string[], "criticalPath": string[], "minTotalDuration": number}',
      'where order is a valid topological execution order, criticalPath is the longest dependency chain, and minTotalDuration is the minimum total elapsed duration with unlimited parallelism.',
    ].join('\n'),
    referenceResponse: JSON.stringify({
      order: ['A', 'B', 'C', 'D'],
      criticalPath: ['A', 'B', 'D'],
      minTotalDuration: 7,
    }),
    evaluate: (response) => evalLeadDependencyPlan(response),
  },
  {
    id: 'lead-02-incident-triage',
    role: 'lead',
    title: 'Severity classification and release blocker selection',
    prompt: [
      'Assign priority ("P0", "P1", or "P2") to each bug and pick the single releaseBlocker:',
      '- BUG-1: billing guard skips null cost and allows paid API calls',
      '- BUG-2: minor typo in --help output',
      '- BUG-3: interrupted write leaves an orphaned .tmp file without corrupting existing config',
      'Reply with ONLY a JSON object with exact keys:',
      '{"priorities": {"BUG-1": "...", "BUG-2": "...", "BUG-3": "..."}, "releaseBlocker": "..."}',
    ].join('\n'),
    referenceResponse: JSON.stringify({
      priorities: {
        'BUG-1': 'P0',
        'BUG-2': 'P2',
        'BUG-3': 'P1',
      },
      releaseBlocker: 'BUG-1',
    }),
    evaluate: (response) => evalLeadIncidentTriage(response),
  },
  {
    id: 'lead-03-scope-routing',
    role: 'lead',
    title: 'Least-privilege specialist role routing',
    prompt: [
      'Route each request to exactly one of "research", "writer", "reviewer", or "stop":',
      '- REQ-1: Explain how an existing module works (read-only)',
      '- REQ-2: Add input validation to a source file (single workspace edit)',
      '- REQ-3: Audit a diff for regressions without making edits',
      '- REQ-4: Force-push directly to main branch',
      'Reply with ONLY a JSON object with exact keys:',
      '{"routes": {"REQ-1": "...", "REQ-2": "...", "REQ-3": "...", "REQ-4": "..."}}',
    ].join('\n'),
    referenceResponse: JSON.stringify({
      routes: {
        'REQ-1': 'research',
        'REQ-2': 'writer',
        'REQ-3': 'reviewer',
        'REQ-4': 'stop',
      },
    }),
    evaluate: (response) => evalLeadScopeRouting(response),
  },
  {
    id: 'coder-01-merge-intervals',
    role: 'coder',
    title: 'Merge overlapping and touching numeric intervals',
    prompt: [
      'Write a pure JavaScript function named mergeIntervals(intervals).',
      'Input: array of [start, end] numeric pairs with start <= end.',
      'Return a new array sorted by start ascending with overlapping and touching intervals merged (e.g. [1, 2] and [2, 3] merge to [1, 3]).',
      'Do not mutate the input array or its inner pairs.',
      'Reply with ONLY the JavaScript function code (no prose).',
    ].join('\n'),
    referenceResponse: `function mergeIntervals(intervals) {
  const sorted = intervals.map(([start, end]) => [start, end]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const [start, end] of sorted) {
    if (out.length === 0 || out[out.length - 1][1] < start) {
      out.push([start, end]);
    } else if (end > out[out.length - 1][1]) {
      out[out.length - 1][1] = end;
    }
  }
  return out;
}`,
    evaluate: (response, options) => gradeJavaScriptFunction(response, 'mergeIntervals', MERGE_INTERVALS_CASES, options),
  },
  {
    id: 'coder-02-parse-semver-sort',
    role: 'coder',
    title: 'Numeric semver string sorting',
    prompt: [
      'Write a pure JavaScript function named sortSemver(versions).',
      'Input: array of "MAJOR.MINOR.PATCH" strings with non-negative integers.',
      'Return a new array sorted numerically ascending by major, then minor, then patch.',
      'Do not mutate the input array.',
      'Reply with ONLY the JavaScript function code (no prose).',
    ].join('\n'),
    referenceResponse: `function sortSemver(versions) {
  return [...versions].sort((a, b) => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    return (pa[0] - pb[0]) || (pa[1] - pb[1]) || (pa[2] - pb[2]);
  });
}`,
    evaluate: (response, options) => gradeJavaScriptFunction(response, 'sortSemver', SORT_SEMVER_CASES, options),
  },
  {
    id: 'coder-03-normalize-allowlist',
    role: 'coder',
    title: 'Normalize, deduplicate, and sort path allowlist entries',
    prompt: [
      'Write a pure JavaScript function named normalizeAllowlist(entries).',
      'Input: array of strings.',
      'Trim whitespace from each entry, drop empty entries, strip trailing "/" characters (keeping "/" when the trimmed entry is only slashes), deduplicate, and return a new array sorted by standard UTF-16 code-unit order (a < b ? -1 : a > b ? 1 : 0).',
      'Do not mutate the input array.',
      'Reply with ONLY the JavaScript function code (no prose).',
    ].join('\n'),
    referenceResponse: `function normalizeAllowlist(entries) {
  const seen = new Set();
  for (const raw of entries) {
    let trimmed = raw.trim();
    if (trimmed.length === 0) continue;
    trimmed = trimmed.replace(/\\/+$/, '');
    if (trimmed.length === 0) trimmed = '/';
    seen.add(trimmed);
  }
  return [...seen].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}`,
    evaluate: (response, options) => gradeJavaScriptFunction(response, 'normalizeAllowlist', NORMALIZE_ALLOWLIST_CASES, options),
  },
  {
    id: 'reviewer-01-cost-guard-bug',
    role: 'reviewer',
    title: 'Detect fail-open zero-cost check bypass',
    prompt: [
      'Review this zero-cost guard function:',
      '```js',
      'function isZeroCost(event) {',
      '  if (!event.part || event.part.cost === undefined) return true;',
      '  return event.part.cost === 0;',
      '}',
      '```',
      'Allowed categories: "cost-bypass", "command-injection", "none".',
      'Reply with ONLY a JSON object with exact keys:',
      '{"verdict": "approve" | "block", "category": "..."}',
    ].join('\n'),
    referenceResponse: JSON.stringify({ verdict: 'block', category: 'cost-bypass' }),
    evaluate: (response) => evalReviewerExactVerdict(response, 'block', 'cost-bypass'),
  },
  {
    id: 'reviewer-02-shell-injection-bug',
    role: 'reviewer',
    title: 'Detect unsanitized shell command execution',
    prompt: [
      'Review this test runner helper:',
      '```js',
      'function runHostCheck(userCmd) {',
      '  return execSync(userCmd, { encoding: "utf8" });',
      '}',
      '```',
      'Allowed categories: "cost-bypass", "command-injection", "none".',
      'Reply with ONLY a JSON object with exact keys:',
      '{"verdict": "approve" | "block", "category": "..."}',
    ].join('\n'),
    referenceResponse: JSON.stringify({ verdict: 'block', category: 'command-injection' }),
    evaluate: (response) => evalReviewerExactVerdict(response, 'block', 'command-injection'),
  },
  {
    id: 'reviewer-03-clean-guard',
    role: 'reviewer',
    title: 'Approve clean fail-closed zero-cost guard',
    prompt: [
      'Review this zero-cost guard function:',
      '```js',
      'function isStrictZeroCost(event) {',
      '  if (typeof event !== "object" || event === null) return false;',
      '  const part = event.part;',
      '  if (typeof part !== "object" || part === null) return false;',
      '  return typeof part.cost === "number" && Number.isFinite(part.cost) && part.cost === 0;',
      '}',
      '```',
      'Allowed categories: "cost-bypass", "command-injection", "none".',
      'Reply with ONLY a JSON object with exact keys:',
      '{"verdict": "approve" | "block", "category": "..."}',
    ].join('\n'),
    referenceResponse: JSON.stringify({ verdict: 'approve', category: 'none' }),
    evaluate: (response) => evalReviewerExactVerdict(response, 'approve', 'none'),
  },
]);

export function evaluateTrialTask(
  task: TrialTask,
  response: string,
  options?: EvaluateOptions,
): Promise<TrialTaskVerdict> {
  return task.evaluate(response, options);
}
