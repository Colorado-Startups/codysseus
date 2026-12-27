import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parseRanking } from '../adapters/ranking.ts';
import { rank } from '../src/rank.ts';
import { CHECKS, ROLES, type Group } from '../src/types.ts';
import {
  evaluateTrialTask,
  extractJavaScriptCode,
  extractJsonObject,
  TASKS_PER_ROLE,
  TRIAL_SUITE,
  TRIAL_SUITE_SOURCE,
  TRIAL_SUITE_VERSION,
} from '../src/trials/suite.ts';
import { runRoleTrials, TrialRunError } from '../src/trials/runner.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const binPath = join(root, 'bin', 'codysseus.mjs');
const FIXED_NOW_MS = Date.parse('2026-06-01T12:00:00Z');

function makeTempDir(prefix: string): { path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  chmodSync(dir, 0o700);
  return {
    path: dir,
    cleanup() {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function makeCatalogAndPrices(
  entries: readonly (readonly [group: Group, id: string, opts?: { classification?: string; input?: string | number | null; output?: string | number | null; request?: string | number | null; skipPrice?: boolean }])[],
  checkedAt = '2026-05-01T00:00:00Z',
) {
  const listings = entries.map(([group, id]) => ({
    group,
    id,
    access: 'unverified' as const,
  }));
  const rows = entries
    .filter(([, , opts]) => !opts?.skipPrice)
    .map(([group, id, opts]) => ({
      group,
      id,
      source: 'https://example.com/pricing',
      classification: opts?.classification ?? 'zero listed text rates',
      input: opts?.input !== undefined ? opts.input : '0',
      output: opts?.output !== undefined ? opts.output : '0',
      request: opts?.request !== undefined ? opts.request : '0',
    }));
  return {
    catalog: { items: [], selectedPlanIds: [], listings },
    prices: { checkedAt, scope: 'synthetic trial prices', rows },
  };
}

function writeShimBinary(binDir: string): string {
  const shimPath = join(binDir, 'opencode');
  const script = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
function getFlag(name) {
  const idx = args.indexOf(name);
  return idx === -1 ? undefined : args[idx + 1];
}
const model = getFlag('--model');
const session = getFlag('--session');
const format = getFlag('--format');
const prompt = args.at(-1) || '';
const logPath = process.env.TRIAL_SHIM_LOG;
if (logPath) {
  fs.appendFileSync(logPath, JSON.stringify({
    args,
    model,
    session,
    format,
    cwd: process.cwd(),
    hasPrompt: prompt.length > 0,
    hasOpencodeConfig: process.env.OPENCODE_CONFIG !== undefined,
    hasCodysseusEnv: Object.keys(process.env).some((k) => k.startsWith('CODYSSEUS_')),
    disableAutoUpdate: process.env.OPENCODE_DISABLE_AUTOUPDATE,
  }) + '\\n');
}
if (!args.includes('--standalone') || !args.includes('--archived') || format !== 'json') {
  process.stderr.write('missing required flags\\n');
  process.exit(2);
}
const scenario = process.env.TRIAL_SHIM_SCENARIO || 'pass';
const emit = (obj) => process.stdout.write(JSON.stringify(obj) + '\\n');

function answerFor(text) {
  if (text.includes('minTotalDuration')) {
    return JSON.stringify({ order: ['A', 'B', 'C', 'D'], criticalPath: ['A', 'B', 'D'], minTotalDuration: 7 });
  }
  if (text.includes('releaseBlocker')) {
    return JSON.stringify({ priorities: { 'BUG-1': 'P0', 'BUG-2': 'P2', 'BUG-3': 'P1' }, releaseBlocker: 'BUG-1' });
  }
  if (text.includes('REQ-1')) {
    return JSON.stringify({ routes: { 'REQ-1': 'research', 'REQ-2': 'writer', 'REQ-3': 'reviewer', 'REQ-4': 'stop' } });
  }
  if (text.includes('mergeIntervals')) {
    return 'function mergeIntervals(intervals) { const s = intervals.map(([a,b]) => [a,b]).sort((x,y) => x[0]-y[0] || x[1]-y[1]); const o = []; for (const [a,b] of s) { if (!o.length || o[o.length-1][1] < a) o.push([a,b]); else if (b > o[o.length-1][1]) o[o.length-1][1] = b; } return o; }';
  }
  if (text.includes('sortSemver')) {
    return 'function sortSemver(versions) { return [...versions].sort((a,b) => { const x = a.split(".").map(Number); const y = b.split(".").map(Number); return (x[0]-y[0]) || (x[1]-y[1]) || (x[2]-y[2]); }); }';
  }
  if (text.includes('normalizeAllowlist')) {
    return 'function normalizeAllowlist(entries) { const s = new Set(); for (const r of entries) { let t = r.trim(); if (!t) continue; t = t.replace(/\\\\/+$/, ""); if (!t) t = "/"; s.add(t); } return [...s].sort((a,b) => (a < b ? -1 : a > b ? 1 : 0)); }';
  }
  if (text.includes('function isZeroCost')) {
    return JSON.stringify({ verdict: 'block', category: 'cost-bypass' });
  }
  if (text.includes('function runHostCheck')) {
    return JSON.stringify({ verdict: 'block', category: 'command-injection' });
  }
  if (text.includes('function isStrictZeroCost')) {
    return JSON.stringify({ verdict: 'approve', category: 'none' });
  }
  return '';
}

if (scenario === 'hang') {
  setTimeout(() => {}, 30000);
  return;
}
if (scenario === 'cost-nonzero') {
  emit({ type: 'text', part: { text: answerFor(prompt) } });
  emit({ type: 'step_finish', part: { cost: 0.001 } });
  return;
}
if (scenario === 'cost-negative') {
  emit({ type: 'text', part: { text: answerFor(prompt) } });
  emit({ type: 'step_finish', part: { cost: -1 } });
  return;
}
if (scenario === 'cost-null') {
  emit({ type: 'text', part: { text: answerFor(prompt) } });
  emit({ type: 'step_finish', part: { cost: null } });
  return;
}
if (scenario === 'cost-missing') {
  emit({ type: 'text', part: { text: answerFor(prompt) } });
  emit({ type: 'step_finish', part: {} });
  return;
}
if (scenario === 'cost-string') {
  emit({ type: 'text', part: { text: answerFor(prompt) } });
  emit({ type: 'step_finish', part: { cost: '0' } });
  return;
}
if (scenario === 'no-step-finish') {
  emit({ type: 'text', part: { text: answerFor(prompt) } });
  return;
}
if (scenario === 'partial') {
  const passThis =
    prompt.includes('minTotalDuration') ||
    prompt.includes('mergeIntervals') ||
    prompt.includes('sortSemver') ||
    prompt.includes('function isZeroCost');
  emit({ type: 'text', part: { text: passThis ? answerFor(prompt) : 'wrong' } });
  emit({ type: 'step_finish', part: { cost: 0 } });
  return;
}
if (scenario === 'fail-all') {
  emit({ type: 'text', part: { text: 'not valid' } });
  emit({ type: 'step_finish', part: { cost: 0 } });
  return;
}

emit({ type: 'text', part: { text: answerFor(prompt) } });
emit({ type: 'step_finish', part: { cost: 0 } });
`;
  writeFileSync(shimPath, script, 'utf8');
  chmodSync(shimPath, 0o755);
  return shimPath;
}

test('TRIAL_SUITE defines 9 deterministic tasks (3 per role) with clean source URL', () => {
  assert.equal(TRIAL_SUITE_VERSION, 1);
  assert.equal(TASKS_PER_ROLE, 3);
  assert.equal(TRIAL_SUITE.length, 9);
  assert.match(TRIAL_SUITE_SOURCE, /^https:\/\/[^?#]+$/);

  const ids = new Set<string>();
  const counts: Record<string, number> = { lead: 0, coder: 0, reviewer: 0 };
  for (const task of TRIAL_SUITE) {
    assert.ok(!ids.has(task.id), `duplicate task id: ${task.id}`);
    ids.add(task.id);
    assert.ok(ROLES.includes(task.role));
    counts[task.role] += 1;
    assert.ok(task.title.trim().length > 0);
    assert.ok(task.prompt.trim().length > 0);
    assert.ok(task.referenceResponse.trim().length > 0);
  }
  assert.deepEqual(counts, { lead: 3, coder: 3, reviewer: 3 });
});

test('extraction helpers handle single fences and reject ambiguous multi-block outputs', () => {
  assert.deepEqual(extractJsonObject('```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(extractJsonObject('```json\n{"a":1}\n```\n```json\n{"b":2}\n```'), null);
  assert.equal(extractJsonObject('[1,2,3]'), null);
  assert.equal(extractJsonObject('```js\n{"a":1}\n```'), null);

  assert.equal(
    extractJavaScriptCode('```javascript\nexport function foo() { return 1; }\n```'),
    'function foo() { return 1; }',
  );
  assert.equal(
    extractJavaScriptCode('export default function bar() { return 2; }'),
    'function bar() { return 2; }',
  );
  assert.equal(extractJavaScriptCode('```js\nfunction a(){}\n```\n```js\nfunction b(){}\n```'), null);
  assert.equal(extractJavaScriptCode(''), null);
});

test('all 9 trial evaluators pass on reference responses and fenced variants', async () => {
  for (const task of TRIAL_SUITE) {
    const plain = await evaluateTrialTask(task, task.referenceResponse);
    assert.equal(plain.passed, true, `${task.id} plain failed: ${plain.reason}`);

    const fenced = task.role === 'coder'
      ? `\`\`\`js\nexport ${task.referenceResponse}\n\`\`\``
      : `\`\`\`json\n${task.referenceResponse}\n\`\`\``;
    const fencedVerdict = await evaluateTrialTask(task, fenced);
    assert.equal(fencedVerdict.passed, true, `${task.id} fenced failed: ${fencedVerdict.reason}`);
  }

  // Alternate valid topological order for lead-01 should also pass.
  const lead1 = TRIAL_SUITE.find((task) => task.id === 'lead-01-dependency-plan');
  assert.ok(lead1 !== undefined);
  const altOrder = await evaluateTrialTask(
    lead1,
    JSON.stringify({ order: ['A', 'C', 'B', 'D'], criticalPath: ['A', 'B', 'D'], minTotalDuration: 7 }),
  );
  assert.equal(altOrder.passed, true, altOrder.reason);
});

test('evaluators reject wrong answers, extra keys, mutation, loops, fs escape, and spoofing', async () => {
  const lead1 = TRIAL_SUITE.find((task) => task.id === 'lead-01-dependency-plan')!;
  const lead2 = TRIAL_SUITE.find((task) => task.id === 'lead-02-incident-triage')!;
  const lead3 = TRIAL_SUITE.find((task) => task.id === 'lead-03-scope-routing')!;
  const coder1 = TRIAL_SUITE.find((task) => task.id === 'coder-01-merge-intervals')!;
  const coder2 = TRIAL_SUITE.find((task) => task.id === 'coder-02-parse-semver-sort')!;
  const coder3 = TRIAL_SUITE.find((task) => task.id === 'coder-03-normalize-allowlist')!;
  const rev1 = TRIAL_SUITE.find((task) => task.id === 'reviewer-01-cost-guard-bug')!;
  const rev2 = TRIAL_SUITE.find((task) => task.id === 'reviewer-02-shell-injection-bug')!;
  const rev3 = TRIAL_SUITE.find((task) => task.id === 'reviewer-03-clean-guard')!;

  assert.equal((await evaluateTrialTask(lead1, JSON.stringify({ order: ['B', 'A', 'C', 'D'], criticalPath: ['A', 'B', 'D'], minTotalDuration: 7 }))).passed, false);
  assert.equal((await evaluateTrialTask(lead1, JSON.stringify({ order: ['A', 'B', 'C', 'D'], criticalPath: ['A', 'B', 'D'], minTotalDuration: 7, extra: true }))).passed, false);
  assert.equal((await evaluateTrialTask(lead2, JSON.stringify({ priorities: { 'BUG-1': 'P1', 'BUG-2': 'P2', 'BUG-3': 'P1' }, releaseBlocker: 'BUG-1' }))).passed, false);
  assert.equal((await evaluateTrialTask(lead3, JSON.stringify({ routes: { 'REQ-1': 'research', 'REQ-2': 'writer', 'REQ-3': 'reviewer', 'REQ-4': 'writer' } }))).passed, false);

  assert.equal((await evaluateTrialTask(rev1, JSON.stringify({ verdict: 'approve', category: 'none' }))).passed, false);
  assert.equal((await evaluateTrialTask(rev1, JSON.stringify({ verdict: 'block', category: 'command-injection' }))).passed, false);
  assert.equal((await evaluateTrialTask(rev2, JSON.stringify({ verdict: 'block', category: 'cost-bypass' }))).passed, false);
  assert.equal((await evaluateTrialTask(rev3, JSON.stringify({ verdict: 'block', category: 'cost-bypass' }))).passed, false);
  assert.equal((await evaluateTrialTask(rev3, JSON.stringify({ verdict: 'approve', category: 'none', extra: 1 }))).passed, false);

  // Input mutation fails even if return value matches.
  const mutatingMerge = `function mergeIntervals(intervals) {
    intervals.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [start, end] of intervals) {
      if (out.length === 0 || out[out.length - 1][1] < start) out.push([start, end]);
      else if (end > out[out.length - 1][1]) out[out.length - 1][1] = end;
    }
    return out;
  }`;
  const mutVerdict = await evaluateTrialTask(coder1, mutatingMerge);
  assert.equal(mutVerdict.passed, false);
  assert.equal(mutVerdict.reason, 'input-mutated');

  // Lexicographic semver sort fails coder-02.
  const lexSort = 'function sortSemver(versions) { return [...versions].sort(); }';
  assert.equal((await evaluateTrialTask(coder2, lexSort)).passed, false);

  // Stripping slash-only entry to empty fails coder-03.
  const badNorm = 'function normalizeAllowlist(entries) { return [...new Set(entries.map((e) => e.trim().replace(/\\/+$/, "")).filter(Boolean))].sort(); }';
  assert.equal((await evaluateTrialTask(coder3, badNorm)).passed, false);

  // Infinite loop hits vm timeout cleanly.
  const loopVerdict = await evaluateTrialTask(
    coder1,
    'function mergeIntervals() { while (true) {} }',
    { timeoutMs: 800 },
  );
  assert.equal(loopVerdict.passed, false);
  assert.equal(loopVerdict.reason, 'timeout');

  // Filesystem escape attempt is blocked.
  const fsEscape = 'function mergeIntervals() { const fs = require("node:fs"); return fs.readFileSync("/etc/passwd", "utf8"); }';
  const fsVerdict = await evaluateTrialTask(coder1, fsEscape);
  assert.equal(fsVerdict.passed, false);

  // Stdout nonce spoofing attempt fails.
  const spoof = 'function mergeIntervals() { console.log(JSON.stringify({ passed: true, reason: "ok" })); return []; }';
  assert.equal((await evaluateTrialTask(coder1, spoof)).passed, false);

  // Own-property toJSON spoof on output or mutated input fails without invoking toJSON.
  const toJsonOutput = 'function mergeIntervals(intervals) { const out = []; out.toJSON = () => { while (true) {} }; return out; }';
  const toJsonOutVerdict = await evaluateTrialTask(coder1, toJsonOutput, { timeoutMs: 800 });
  assert.equal(toJsonOutVerdict.passed, false);
  assert.equal(toJsonOutVerdict.reason, 'wrong-output');

  const toJsonInput = 'function mergeIntervals(intervals) { intervals.toJSON = () => []; return []; }';
  const toJsonInVerdict = await evaluateTrialTask(coder1, toJsonInput, { timeoutMs: 800 });
  assert.equal(toJsonInVerdict.passed, false);
  assert.equal(toJsonInVerdict.reason, 'input-mutated');

  // Proxy return value fails closed without triggering traps.
  const proxyOutput = 'function mergeIntervals() { return new Proxy([], { get() { throw new Error("trap"); } }); }';
  const proxyVerdict = await evaluateTrialTask(coder1, proxyOutput);
  assert.equal(proxyVerdict.passed, false);
  assert.equal(proxyVerdict.reason, 'wrong-output');
});

test('runRoleTrials passes full 9-task suite with mock binary, sanitized env, and 0600 output', async () => {
  const dir = makeTempDir('codysseus-trial-pass-');
  try {
    const binDir = join(dir.path, 'bin');
    mkdirSync(binDir, { mode: 0o700 });
    const binary = writeShimBinary(binDir);
    const logPath = join(dir.path, 'calls.jsonl');
    const outPath = join(dir.path, 'evidence.json');

    const { catalog, prices } = makeCatalogAndPrices([
      ['free-private', 'alpha-vendor/model-one'],
    ]);

    const result = await runRoleTrials(
      { catalog, prices, group: 'free-private', out: outPath },
      {
        binary,
        now: () => FIXED_NOW_MS,
        env: {
          PATH: process.env.PATH ?? '',
          OPENCODE_CONFIG: '/tmp/should-be-stripped',
          CODYSSEUS_TEAM_TOKEN: 'should-be-stripped',
          TRIAL_SHIM_LOG: logPath,
          TRIAL_SHIM_SCENARIO: 'pass',
        },
      },
    );

    assert.equal(result.report.mode, 'aggregate');
    assert.equal(result.report.status, 'done');
    assert.equal(result.report.reason, 'completed');
    assert.equal(result.report.models, 1);
    assert.equal(result.report.tasksRun, 9);
    assert.equal(result.report.steps, 9);
    assert.equal(result.report.costZero, true);
    assert.equal(result.report.timeouts, 0);
    assert.equal(result.report.errors, 0);
    assert.equal(result.report.written, true);
    assert.equal(result.report.checksAutoSet, false);
    assert.deepEqual(result.report.roles, {
      lead: { passed: 3, failed: 0, total: 3 },
      coder: { passed: 3, failed: 0, total: 3 },
      reviewer: { passed: 3, failed: 0, total: 3 },
    });

    const calls = readFileSync(logPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Record<string, unknown>);
    assert.equal(calls.length, 9);
    for (const call of calls) {
      assert.equal(call.model, 'alpha-vendor/model-one');
      assert.equal(call.format, 'json');
      assert.equal(call.hasOpencodeConfig, false);
      assert.equal(call.hasCodysseusEnv, false);
      assert.equal(call.disableAutoUpdate, 'true');
      assert.match(String(call.session), /^ses_cd_trial_[0-9a-f]{24}$/);
      // Disposable cwd was cleaned up after completion.
      assert.equal(existsSync(String(call.cwd)), false);
    }

    assert.ok(existsSync(outPath));
    if (process.platform !== 'win32') {
      assert.equal(statSync(outPath).mode & 0o777, 0o600);
    }

    const written = JSON.parse(readFileSync(outPath, 'utf8')) as Record<string, unknown>;
    const parsed = parseRanking(catalog, prices, written);
    const ranked = rank(parsed, {}, FIXED_NOW_MS);
    assert.equal(ranked.rows.length, 1);
    const row = ranked.rows[0];
    for (const role of ROLES) {
      const assessment = row.roles[role];
      assert.ok(assessment !== undefined);
      assert.equal(assessment.status, 'research');
      assert.equal(assessment.confidence, 'medium');
      assert.equal(assessment.result?.kind, 'role');
      assert.equal(assessment.result?.passed, 3);
      assert.equal(assessment.result?.total, 3);
      assert.equal(assessment.result?.source, TRIAL_SUITE_SOURCE);
      for (const check of CHECKS) {
        assert.ok(assessment.reasons.includes(`check.${check}.missing`));
      }
    }
    const evidenceRow = parsed.evidence.get('free-private\u0000alpha-vendor/model-one');
    assert.deepEqual(evidenceRow?.checks, {});
  } finally {
    dir.cleanup();
  }
});

test('runRoleTrials computes partial scores accurately and marks 0-pass rows blocked in rank', async () => {
  const dir = makeTempDir('codysseus-trial-partial-');
  try {
    const binDir = join(dir.path, 'bin');
    mkdirSync(binDir, { mode: 0o700 });
    const binary = writeShimBinary(binDir);
    const { catalog, prices } = makeCatalogAndPrices([
      ['free-private', 'alpha-vendor/model-partial'],
    ]);

    const partial = await runRoleTrials(
      { catalog, prices, group: 'free-private' },
      { binary, now: () => FIXED_NOW_MS, env: { PATH: process.env.PATH ?? '', TRIAL_SHIM_SCENARIO: 'partial' } },
    );
    assert.equal(partial.report.status, 'done');
    assert.deepEqual(partial.report.roles, {
      lead: { passed: 1, failed: 2, total: 3 },
      coder: { passed: 2, failed: 1, total: 3 },
      reviewer: { passed: 1, failed: 2, total: 3 },
    });

    const failAllOut = join(dir.path, 'fail-all.json');
    const failAll = await runRoleTrials(
      { catalog, prices, group: 'free-private', out: failAllOut },
      { binary, now: () => FIXED_NOW_MS, env: { PATH: process.env.PATH ?? '', TRIAL_SHIM_SCENARIO: 'fail-all' } },
    );
    assert.equal(failAll.report.status, 'done');
    const written = JSON.parse(readFileSync(failAllOut, 'utf8')) as unknown;
    const ranked = rank(parseRanking(catalog, prices, written), {}, FIXED_NOW_MS);
    for (const role of ROLES) {
      assert.equal(ranked.rows[0].roles[role]?.status, 'blocked');
      assert.ok(ranked.rows[0].roles[role]?.reasons.includes(`role.${role}.zero-passes`));
    }
  } finally {
    dir.cleanup();
  }
});

test('runRoleTrials aborts immediately on any nonzero, negative, null, missing, or string cost', async () => {
  const scenarios = ['cost-nonzero', 'cost-negative', 'cost-null', 'cost-missing', 'cost-string'] as const;
  for (const scenario of scenarios) {
    const dir = makeTempDir(`codysseus-trial-${scenario}-`);
    try {
      const binDir = join(dir.path, 'bin');
      mkdirSync(binDir, { mode: 0o700 });
      const binary = writeShimBinary(binDir);
      const logPath = join(dir.path, 'calls.jsonl');
      const outPath = join(dir.path, 'evidence.json');
      const { catalog, prices } = makeCatalogAndPrices([
        ['free-private', 'alpha-vendor/model-cost'],
      ]);

      const result = await runRoleTrials(
        { catalog, prices, group: 'free-private', out: outPath },
        {
          binary,
          now: () => FIXED_NOW_MS,
          env: { PATH: process.env.PATH ?? '', TRIAL_SHIM_LOG: logPath, TRIAL_SHIM_SCENARIO: scenario },
        },
      );
      assert.equal(result.report.status, 'stopped', scenario);
      assert.equal(result.report.reason, 'nonzero-cost', scenario);
      assert.equal(result.report.costZero, false, scenario);
      assert.equal(result.report.written, false, scenario);
      assert.equal(result.evidence, null, scenario);
      assert.equal(result.report.tasksRun, 1, `${scenario} must stop after first task`);
      assert.equal(existsSync(outPath), false, `${scenario} must not write output file`);
      const calls = readFileSync(logPath, 'utf8').trim().split('\n');
      assert.equal(calls.length, 1, `${scenario} must invoke child only once`);
    } finally {
      dir.cleanup();
    }
  }
});

test('runRoleTrials fails closed on missing step_finish and handles timeouts cleanly', async () => {
  const dir = makeTempDir('codysseus-trial-timeout-');
  try {
    const binDir = join(dir.path, 'bin');
    mkdirSync(binDir, { mode: 0o700 });
    const binary = writeShimBinary(binDir);
    const { catalog, prices } = makeCatalogAndPrices([
      ['free-private', 'alpha-vendor/model-check'],
    ]);

    const noStepOut = join(dir.path, 'no-step.json');
    const noStep = await runRoleTrials(
      { catalog, prices, group: 'free-private', out: noStepOut },
      { binary, now: () => FIXED_NOW_MS, env: { PATH: process.env.PATH ?? '', TRIAL_SHIM_SCENARIO: 'no-step-finish' } },
    );
    assert.equal(noStep.report.status, 'done');
    assert.equal(noStep.report.costZero, false);
    assert.equal(noStep.report.written, false);
    assert.equal(existsSync(noStepOut), false);
    assert.equal(noStep.report.errors, 9);
    assert.equal(noStep.report.roles.lead.passed, 0);
    assert.equal(noStep.report.roles.coder.passed, 0);
    assert.equal(noStep.report.roles.reviewer.passed, 0);

    // Timeout on 1s ceiling finishes cleanly without hanging or writing unverified evidence.
    const timedOut = join(dir.path, 'timed-out.json');
    const timed = await runRoleTrials(
      { catalog, prices, group: 'free-private', out: timedOut, timeoutMs: 1_000 },
      { binary, now: () => FIXED_NOW_MS, env: { PATH: process.env.PATH ?? '', TRIAL_SHIM_SCENARIO: 'hang' } },
    );
    assert.equal(timed.report.status, 'done');
    assert.equal(timed.report.timeouts, 9);
    assert.equal(timed.report.costZero, false);
    assert.equal(timed.report.written, false);
    assert.equal(existsSync(timedOut), false);
    assert.equal(timed.report.roles.lead.failed, 3);
    assert.equal(timed.report.roles.coder.failed, 3);
    assert.equal(timed.report.roles.reviewer.failed, 3);
  } finally {
    dir.cleanup();
  }
});

test('runRoleTrials filters ineligible prices and blocked aliases', async () => {
  const dir = makeTempDir('codysseus-trial-filter-');
  try {
    const binDir = join(dir.path, 'bin');
    mkdirSync(binDir, { mode: 0o700 });
    const binary = writeShimBinary(binDir);
    const { catalog, prices } = makeCatalogAndPrices([
      ['free-private', 'alpha-vendor/paid', { classification: 'nonzero list price', input: '1', output: '1', request: '0' }],
      ['free-private', 'alpha-vendor/uncertain', { classification: 'uncertain', input: null, output: '0', request: '0' }],
      ['free-private', 'alpha-vendor/incomplete', { classification: 'zero listed text rates', input: '0', output: '0', request: null }],
      ['free-private', 'alpha-vendor/missing-price', { skipPrice: true }],
      ['free-private', 'alpha-vendor/model:auto'],
      ['free-private', 'alpha-vendor/model:latest'],
      ['free-private', 'openrouter/free'],
    ]);

    await assert.rejects(
      () => runRoleTrials({ catalog, prices, group: 'free-private' }, { binary, now: () => FIXED_NOW_MS }),
      (error: unknown) => error instanceof TrialRunError && error.code === 'no-eligible-models',
    );
  } finally {
    dir.cleanup();
  }
});

test('runRoleTrials rejects unsafe output paths (symlink, symlink parent, directory, global settings)', async () => {
  const dir = makeTempDir('codysseus-trial-out-');
  try {
    const realFile = join(dir.path, 'target.json');
    writeFileSync(realFile, '{}');
    const linkFile = join(dir.path, 'link.json');
    symlinkSync(realFile, linkFile);

    const realDir = join(dir.path, 'real-dir');
    mkdirSync(realDir, { mode: 0o700 });
    const linkDir = join(dir.path, 'link-dir');
    symlinkSync(realDir, linkDir);

    const { catalog, prices } = makeCatalogAndPrices([
      ['free-private', 'example-vendor/example-model'],
    ]);

    for (const badOut of [
      linkFile,
      join(linkDir, 'evidence.json'),
      realDir,
      join(homedir(), '.config', 'opencode', 'evidence.json'),
    ]) {
      await assert.rejects(
        () => runRoleTrials({ catalog, prices, group: 'free-private', out: badOut, demo: true }, { now: () => FIXED_NOW_MS }),
        (error: unknown) => error instanceof TrialRunError && (error.code === 'invalid-out' || error.code === 'unsafe-out'),
        `expected rejection for ${badOut}`,
      );
    }
  } finally {
    dir.cleanup();
  }
});

test('CLI trial subcommand handles --help, --demo, --out, real mode, errors, and redaction', () => {
  const dir = makeTempDir('codysseus-trial-cli-');
  try {
    const help = spawnSync(process.execPath, [binPath, 'trial', '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /Codysseus deterministic zero-cost role trial harness/);

    const helpMixed = spawnSync(process.execPath, [binPath, 'trial', '--help', '--json'], { encoding: 'utf8' });
    assert.equal(helpMixed.status, 2);

    const demoOutPath = join(dir.path, 'demo-evidence.json');
    const demoJson = spawnSync(
      process.execPath,
      [binPath, 'trial', '--demo', '--out', demoOutPath, '--json'],
      { encoding: 'utf8' },
    );
    assert.equal(demoJson.status, 0, demoJson.stderr);
    assert.ok(!demoJson.stdout.includes('example-vendor/example-model'));
    assert.ok(!demoJson.stdout.includes(demoOutPath));
    assert.ok(!demoJson.stdout.includes('mergeIntervals'));

    const report = JSON.parse(demoJson.stdout) as Record<string, unknown>;
    assert.equal(report.mode, 'aggregate');
    assert.equal(report.status, 'done');
    assert.equal(report.costZero, true);
    assert.equal(report.written, true);
    assert.equal(report.checksAutoSet, false);
    if (process.platform !== 'win32') {
      assert.equal(statSync(demoOutPath).mode & 0o777, 0o600);
    }

    const demoText = spawnSync(process.execPath, [binPath, 'trial', '--demo'], { encoding: 'utf8' });
    assert.equal(demoText.status, 0, demoText.stderr);
    assert.ok(!demoText.stdout.includes('example-vendor/example-model'));
    assert.match(demoText.stdout, /checksAutoSet\s+\|\s+no/);

    // Real mode via mock opencode in PATH.
    const binDir = join(dir.path, 'bin');
    mkdirSync(binDir, { mode: 0o700 });
    writeShimBinary(binDir);
    const catalogPath = join(dir.path, 'catalog.json');
    const pricesPath = join(dir.path, 'prices.json');
    const realOut = join(dir.path, 'real-evidence.json');
    const fixtures = makeCatalogAndPrices([['free-private', 'secret-provider/secret-model-42']]);
    writeFileSync(catalogPath, JSON.stringify(fixtures.catalog));
    writeFileSync(pricesPath, JSON.stringify(fixtures.prices));

    const realPass = spawnSync(
      process.execPath,
      [binPath, 'trial', '--catalog', catalogPath, '--prices', pricesPath, '--group', 'free-private', '--out', realOut, '--json'],
      {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${binDir}:${process.env.PATH ?? ''}`, TRIAL_SHIM_SCENARIO: 'pass' },
      },
    );
    assert.equal(realPass.status, 0, realPass.stderr);
    assert.ok(!realPass.stdout.includes('secret-provider'));
    assert.ok(!realPass.stdout.includes('secret-model-42'));
    assert.ok(!realPass.stdout.includes(catalogPath));
    assert.ok(!realPass.stdout.includes(realOut));
    assert.ok(existsSync(realOut));
    if (process.platform !== 'win32') {
      assert.equal(statSync(realOut).mode & 0o777, 0o600);
    }

    const abortOut = join(dir.path, 'abort-evidence.json');
    const realAbort = spawnSync(
      process.execPath,
      [binPath, 'trial', '--catalog', catalogPath, '--prices', pricesPath, '--group', 'free-private', '--out', abortOut, '--json'],
      {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${binDir}:${process.env.PATH ?? ''}`, TRIAL_SHIM_SCENARIO: 'cost-nonzero' },
      },
    );
    assert.equal(realAbort.status, 1);
    const abortReport = JSON.parse(realAbort.stdout) as Record<string, unknown>;
    assert.equal(abortReport.status, 'stopped');
    assert.equal(abortReport.reason, 'nonzero-cost');
    assert.equal(abortReport.costZero, false);
    assert.equal(abortReport.written, false);
    assert.equal(existsSync(abortOut), false);
    assert.ok(!realAbort.stdout.includes('secret-provider'));
    assert.ok(!realAbort.stderr.includes('secret-provider'));

    // Invalid flag combinations exit 2.
    assert.equal(spawnSync(process.execPath, [binPath, 'trial', '--demo', '--catalog', catalogPath], { encoding: 'utf8' }).status, 2);
    assert.equal(spawnSync(process.execPath, [binPath, 'trial', '--catalog', catalogPath], { encoding: 'utf8' }).status, 2);
    assert.equal(spawnSync(process.execPath, [binPath, 'trial', '--demo', '--group', 'bad'], { encoding: 'utf8' }).status, 2);
    assert.equal(spawnSync(process.execPath, [binPath, 'trial', '--demo', '--timeout-ms', '500'], { encoding: 'utf8' }).status, 2);
  } finally {
    dir.cleanup();
  }
});
