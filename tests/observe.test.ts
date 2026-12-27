import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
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
import { parseAcp } from '../adapters/acp.ts';
import { InputError } from '../adapters/public.ts';
import {
  buildDemoObservedModels,
  buildObservedSnapshot,
  buildObservedSnapshotDetailed,
  dumpOpenCodeModelsFromCli,
  ObserveError,
  runObserve,
  writeObservedSnapshotAtomic0600,
} from '../src/observe.ts';
import { projectProfiles } from '../src/setup.ts';
import { CHECKS, type Group } from '../src/types.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const binPath = join(root, 'bin', 'codysseus.mjs');
const FIXED_NOW_MS = Date.parse('2026-06-01T12:00:00Z');

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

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

function makeInventory(entries: readonly (readonly [Group, string])[]) {
  const groups: Record<Group, string[]> = {
    'free-private': [],
    'free-public': [],
    'included-private': [],
  };
  for (const [group, id] of entries) {
    groups[group].push(id);
  }
  return { version: 1, groups };
}

function makeSetupFixtures(entries: readonly (readonly [Group, string])[], effort = 'medium') {
  const inventory = makeInventory(entries);
  const catalog = {
    items: [],
    selectedPlanIds: [],
    listings: entries.map(([group, id]) => ({ group, id, access: 'unverified' as const })),
  };
  const prices = {
    checkedAt: '2026-05-01T00:00:00Z',
    scope: 'synthetic observe setup test',
    rows: entries.map(([group, id]) => ({
      group,
      id,
      source: 'https://example.com/pricing',
      classification: 'zero listed text rates',
      input: '0',
      output: '0',
      request: '0',
    })),
  };
  const evidence = {
    version: 1,
    rows: entries.map(([group, id]) => ({
      group,
      id,
      version: `v1-${id}`,
      effort,
      source: 'https://example.com/evidence',
      checkedAt: '2026-05-02T00:00:00Z',
      expiresAt: '2099-01-01T00:00:00Z',
      checks: Object.fromEntries(CHECKS.map((check) => [check, true])),
      roles: {
        lead: { kind: 'role', passed: 3, total: 3, source: 'https://example.com/trial', checkedAt: '2026-05-02T00:00:00Z' },
        coder: { kind: 'role', passed: 3, total: 3, source: 'https://example.com/trial', checkedAt: '2026-05-02T00:00:00Z' },
        reviewer: { kind: 'role', passed: 3, total: 3, source: 'https://example.com/trial', checkedAt: '2026-05-02T00:00:00Z' },
      },
    })),
  };
  return { inventory, catalog, prices, evidence };
}

function writeMockOpenCode(binDir: string, scriptBody: string): string {
  const shimPath = join(binDir, 'opencode');
  writeFileSync(shimPath, `#!/usr/bin/env node\n${scriptBody}\n`, 'utf8');
  chmodSync(shimPath, 0o755);
  return shimPath;
}

test('buildObservedSnapshot normalizes all supported OpenCode formats and passes parseAcp + projectProfiles', () => {
  const entries: readonly (readonly [Group, string])[] = [
    ['free-private', 'alpha-vendor/model-a'],
    ['free-public', 'beta-vendor/nested/model-b:2.0'],
    ['included-private', 'gamma-vendor/model-c'],
  ];
  const { inventory, catalog, prices, evidence } = makeSetupFixtures(entries, 'medium');

  const expected = {
    version: 1 as const,
    groups: {
      'free-private': [{ id: 'alpha-vendor/model-a', name: 'Alpha A', efforts: ['low', 'medium', 'high'] }],
      'free-public': [{ id: 'beta-vendor/nested/model-b:2.0', name: 'Beta B', efforts: ['low', 'medium', 'high'] }],
      'included-private': [{ id: 'gamma-vendor/model-c', name: 'Gamma C', efforts: ['low', 'medium', 'high'] }],
    },
  };

  // 1. OpenCode GET /model array
  const getModelArray = [
    {
      providerID: 'alpha-vendor',
      id: 'model-a',
      name: 'Alpha A',
      variants: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }],
      cost: { input: 0, output: 0 },
    },
    {
      providerID: 'beta-vendor',
      id: 'nested/model-b:2.0',
      name: 'Beta B',
      variants: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }],
      limit: { context: 128000 },
    },
    {
      providerID: 'gamma-vendor',
      id: 'model-c',
      name: 'Gamma C',
      variants: { low: {}, medium: {}, high: {}, disabled_opt: { disabled: true } },
    },
  ];
  assert.deepEqual(parseAcp(buildObservedSnapshot(inventory, getModelArray)), expected);

  // 2. Qualified ID array with efforts / string variants
  const qualifiedArray = [
    { id: 'alpha-vendor/model-a', label: 'Alpha A', efforts: ['low', 'medium', 'high'] },
    { id: 'beta-vendor/nested/model-b:2.0', displayName: 'Beta B', variants: ['low', 'medium', 'high'] },
    { id: 'gamma-vendor/model-c', name: 'Gamma C', reasoningEfforts: ['low', 'medium', 'high'] },
  ];
  assert.deepEqual(parseAcp(buildObservedSnapshot(inventory, qualifiedArray)), expected);

  // 3. Wrapped { models: [...] } and { data: [...] }
  assert.deepEqual(parseAcp(buildObservedSnapshot(inventory, { models: getModelArray })), expected);
  assert.deepEqual(parseAcp(buildObservedSnapshot(inventory, { data: qualifiedArray })), expected);

  // 4. OpenCode config { providers: { ... } }
  const configProviders = {
    providers: {
      'alpha-vendor': {
        name: 'Alpha',
        models: {
          'model-a': { name: 'Alpha A', variants: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }] },
        },
      },
      'beta-vendor': {
        id: 'beta-vendor',
        models: [
          { id: 'nested/model-b:2.0', name: 'Beta B', options: { variants: ['low', 'medium', 'high'] } },
        ],
      },
      'gamma-vendor': {
        models: {
          'model-c': {
            name: 'Gamma C',
            variants: { low: {}, medium: {}, high: {}, off1: { disabled: true }, off2: { enabled: false } },
          },
        },
      },
    },
  };
  assert.deepEqual(parseAcp(buildObservedSnapshot(inventory, configProviders)), expected);

  // 5. OpenCode models.json provider map (with disabled variants excluded)
  const modelsJsonMap = {
    'alpha-vendor': {
      models: {
        'model-a': { name: 'Alpha A', variants: { low: {}, medium: {}, high: {}, nope: { disabled: true } } },
      },
    },
    'beta-vendor': {
      models: {
        'nested/model-b:2.0': { name: 'Beta B', variants: { low: {}, medium: {}, high: {}, off: { enabled: false } } },
      },
    },
    'gamma-vendor': {
      models: {
        'model-c': { name: 'Gamma C', variants: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }] },
      },
    },
  };
  assert.deepEqual(parseAcp(buildObservedSnapshot(inventory, modelsJsonMap)), expected);

  // 6. Existing { version: 1, groups: { ... } } snapshot re-filtered
  const existingSnapshot = {
    version: 1,
    groups: {
      'free-private': [
        { id: 'alpha-vendor/model-a', name: 'Alpha A', efforts: ['low', 'medium', 'high'] },
        { id: 'unknown-vendor/ignored', name: 'Ignored', efforts: ['low'] },
      ],
      'free-public': [
        { id: 'beta-vendor/nested/model-b:2.0', name: 'Beta B', efforts: ['low', 'medium', 'high'] },
      ],
      'included-private': [
        { id: 'gamma-vendor/model-c', name: 'Gamma C', efforts: ['low', 'medium', 'high'] },
      ],
    },
  };
  assert.deepEqual(parseAcp(buildObservedSnapshot(inventory, existingSnapshot)), expected);

  // 7. Plain-text opencode models --standalone lines
  const plainLines = [
    'alpha-vendor/model-a',
    'unknown-vendor/extra',
    'beta-vendor/nested/model-b:2.0',
    'gamma-vendor/model-c',
  ].join('\n');
  const plainSnapshot = buildObservedSnapshot(inventory, plainLines);
  assert.deepEqual(parseAcp(plainSnapshot), {
    version: 1,
    groups: {
      'free-private': [{ id: 'alpha-vendor/model-a', name: 'alpha-vendor/model-a', efforts: [] }],
      'free-public': [{ id: 'beta-vendor/nested/model-b:2.0', name: 'beta-vendor/nested/model-b:2.0', efforts: [] }],
      'included-private': [{ id: 'gamma-vendor/model-c', name: 'gamma-vendor/model-c', efforts: [] }],
    },
  });

  // 8. Verbose header + JSON metadata block lines
  const verboseLines = [
    'alpha-vendor/model-a',
    '{',
    '  "name": "Alpha A",',
    '  "variants": { "low": {}, "medium": {}, "high": {} }',
    '}',
    'beta-vendor/nested/model-b:2.0',
    '{"name": "Beta B", "efforts": ["low", "medium", "high"]}',
    'gamma-vendor/model-c',
    '{"name": "Gamma C", "variants": [{"id": "low"}, {"id": "medium"}, {"id": "high"}]}',
  ].join('\n');
  assert.deepEqual(parseAcp(buildObservedSnapshot(inventory, verboseLines)), expected);

  // Verify projectProfiles accepts snapshot with zero blockers (no observation.missing).
  const profiles = projectProfiles(
    { catalog, inventory, prices, evidence, acp: expected },
    { publicCleared: true },
    FIXED_NOW_MS,
  );
  assert.equal(profiles.length, 3);
  for (const profile of profiles) {
    assert.deepEqual(profile.blockers, [], `expected no blockers for ${profile.group}`);
    assert.ok(profile.defaultId !== null);
  }
});

test('buildObservedSnapshot excludes unknown IDs, deduplicates deterministically, and preserves inventory order', () => {
  const inventory = makeInventory([
    ['free-private', 'alpha/second'],
    ['free-private', 'alpha/first'],
    ['free-public', 'beta/missing-effort'],
  ]);

  const rawModels = [
    { id: 'unlisted/one', name: 'Should Be Excluded', efforts: ['low'] },
    { id: 'alpha/first', name: 'alpha/first', efforts: ['high', ' medium ', 'high'] },
    { id: 'alpha/first', name: 'Alpha First Custom', efforts: ['medium', 'low'] },
    { id: 'alpha/first', name: 'Should Not Override', efforts: ['low', 'max'] },
    { id: 'alpha/second', name: 'Alpha Second', efforts: ['low', 'low'] },
    'beta/missing-effort',
    'unlisted/one',
  ];

  const detailed = buildObservedSnapshotDetailed(inventory, rawModels);
  assert.equal(detailed.rawModels, 4);
  assert.equal(detailed.duplicates, 3);
  assert.equal(detailed.excluded, 1);

  assert.deepEqual(detailed.snapshot, {
    version: 1,
    groups: {
      'free-private': [
        { id: 'alpha/second', name: 'Alpha Second', efforts: ['low'] },
        { id: 'alpha/first', name: 'Alpha First Custom', efforts: ['high', 'medium', 'low', 'max'] },
      ],
      'free-public': [
        { id: 'beta/missing-effort', name: 'beta/missing-effort', efforts: [] },
      ],
      'included-private': [],
    },
  });
  assert.deepEqual(parseAcp(detailed.snapshot), detailed.snapshot);

  // Empty models.json object yields valid empty snapshot.
  const emptyDetailed = buildObservedSnapshotDetailed(inventory, {});
  assert.equal(emptyDetailed.rawModels, 0);
  assert.equal(emptyDetailed.duplicates, 0);
  assert.equal(emptyDetailed.excluded, 0);
  assert.deepEqual(parseAcp(emptyDetailed.snapshot), {
    version: 1,
    groups: { 'free-private': [], 'free-public': [], 'included-private': [] },
  });
});

test('buildObservedSnapshot fails closed on malformed inventory or model inputs', () => {
  const validInv = makeInventory([['free-private', 'alpha/one']]);

  assert.throws(() => buildObservedSnapshot({ version: 2, groups: {} }, []), InputError);
  assert.throws(() => buildObservedSnapshot(validInv, null), InputError);
  assert.throws(() => buildObservedSnapshot(validInv, 42), InputError);
  assert.throws(() => buildObservedSnapshot(validInv, { foo: 'bar' }), InputError);
  assert.throws(() => buildObservedSnapshot(validInv, { version: 2, groups: {} }), InputError);
  assert.throws(() => buildObservedSnapshot(validInv, '{bad'), InputError);
  assert.throws(() => buildObservedSnapshot(validInv, 'hello world'), InputError);
  assert.throws(
    () => buildObservedSnapshot(validInv, [{ id: 'alpha/one', name: 'bad\u0000name', efforts: [] }]),
    InputError,
  );
  assert.throws(
    () => buildObservedSnapshot(validInv, [{ id: 'alpha/one', name: 'ok', efforts: ['bad\u0007effort'] }]),
    InputError,
  );
  assert.throws(
    () => buildObservedSnapshot(validInv, [{ id: 'alpha/one', name: 'ok', efforts: [''] }]),
    InputError,
  );
  assert.throws(
    () => buildObservedSnapshot(validInv, [{ id: 'alpha/one', name: 'ok', efforts: [123] }]),
    InputError,
  );
});

test('writeObservedSnapshotAtomic0600 writes mode 0600 atomically and refuses unsafe targets', () => {
  const dir = makeTempDir('codysseus-observe-write-');
  try {
    const outPath = join(dir.path, 'acp.json');
    const first = {
      version: 1 as const,
      groups: {
        'free-private': [{ id: 'alpha/one', name: 'One', efforts: ['low'] }],
        'free-public': [],
        'included-private': [],
      },
    };
    const second = {
      version: 1 as const,
      groups: {
        'free-private': [{ id: 'alpha/one', name: 'One Updated', efforts: ['low', 'high'] }],
        'free-public': [],
        'included-private': [],
      },
    };

    writeObservedSnapshotAtomic0600(outPath, first);
    assert.ok(existsSync(outPath));
    if (process.platform !== 'win32') {
      assert.equal(statSync(outPath).mode & 0o777, 0o600);
    }
    assert.deepEqual(parseAcp(readJson(outPath)), first);

    // Replace existing regular file cleanly with no leftover temp files.
    writeObservedSnapshotAtomic0600(outPath, second);
    assert.deepEqual(parseAcp(readJson(outPath)), second);
    assert.deepEqual(readdirSync(dir.path), ['acp.json']);

    // Symlink target rejected.
    const symlinkTarget = join(dir.path, 'link.json');
    symlinkSync(outPath, symlinkTarget);
    assert.throws(
      () => writeObservedSnapshotAtomic0600(symlinkTarget, first),
      (err: unknown) => err instanceof ObserveError && err.code === 'symlink-forbidden',
    );

    // Symlink parent rejected.
    const realSub = join(dir.path, 'real-sub');
    mkdirSync(realSub, { mode: 0o700 });
    const nestedSub = join(realSub, 'nested');
    mkdirSync(nestedSub, { mode: 0o700 });
    const symlinkParent = join(dir.path, 'link-sub');
    symlinkSync(realSub, symlinkParent);
    assert.throws(
      () => writeObservedSnapshotAtomic0600(join(symlinkParent, 'acp.json'), first),
      (err: unknown) => err instanceof ObserveError && err.code === 'symlink-forbidden',
    );
    // Nested symlink ancestor rejected.
    assert.throws(
      () => writeObservedSnapshotAtomic0600(join(symlinkParent, 'nested', 'acp.json'), first),
      (err: unknown) => err instanceof ObserveError && err.code === 'symlink-forbidden',
    );

    // Directory target and trailing slash rejected.
    assert.throws(
      () => writeObservedSnapshotAtomic0600(realSub, first),
      (err: unknown) => err instanceof ObserveError && err.code === 'invalid-out',
    );
    assert.throws(
      () => writeObservedSnapshotAtomic0600(`${outPath}/`, first),
      (err: unknown) => err instanceof ObserveError && err.code === 'invalid-out',
    );

    // Hardlink target (nlink > 1) rejected.
    const hardlinkPath = join(dir.path, 'hardlink.json');
    linkSync(outPath, hardlinkPath);
    assert.throws(
      () => writeObservedSnapshotAtomic0600(hardlinkPath, first),
      (err: unknown) => err instanceof ObserveError && err.code === 'invalid-out',
    );
    rmSync(hardlinkPath, { force: true });

    // Insecure parent directory modes rejected on POSIX.
    if (process.platform !== 'win32') {
      for (const badMode of [0o755, 0o750, 0o777, 0o705]) {
        const looseDir = join(dir.path, `loose-${badMode.toString(8)}`);
        mkdirSync(looseDir, { mode: 0o700 });
        chmodSync(looseDir, badMode);
        assert.throws(
          () => writeObservedSnapshotAtomic0600(join(looseDir, 'acp.json'), first),
          (err: unknown) => err instanceof ObserveError && err.code === 'insecure-parent',
          `expected insecure-parent for mode ${badMode.toString(8)}`,
        );
      }
    }

    // Global AI settings directories rejected.
    const home = homedir();
    for (const badGlobal of [
      join(home, '.config', 'opencode', 'acp.json'),
      join(home, '.devin', 'acp.json'),
      join(home, '.claude', 'acp.json'),
      join(home, '.gemini', 'acp.json'),
    ]) {
      assert.throws(
        () => writeObservedSnapshotAtomic0600(badGlobal, first),
        (err: unknown) => err instanceof ObserveError && err.code === 'unsafe-out',
        `expected unsafe-out for ${badGlobal}`,
      );
    }

    // Root and home directories rejected.
    assert.throws(
      () => writeObservedSnapshotAtomic0600('/acp.json', first),
      (err: unknown) => err instanceof ObserveError && err.code === 'insecure-parent',
    );
    assert.throws(
      () => writeObservedSnapshotAtomic0600(join(home, 'acp.json'), first),
      (err: unknown) => err instanceof ObserveError && err.code === 'insecure-parent',
    );

    // Control characters rejected.
    assert.throws(
      () => writeObservedSnapshotAtomic0600(join(dir.path, 'bad\nname.json'), first),
      (err: unknown) => err instanceof ObserveError && err.code === 'invalid-out',
    );
  } finally {
    dir.cleanup();
  }
});

test('dumpOpenCodeModelsFromCli isolates env and cwd, parses plain/JSON, and fails closed', () => {
  const dir = makeTempDir('codysseus-observe-cli-dump-');
  try {
    const binDir = join(dir.path, 'bin');
    mkdirSync(binDir, { mode: 0o700 });
    const logPath = join(dir.path, 'call.json');

    const okShim = writeMockOpenCode(
      binDir,
      `
const fs = require('node:fs');
fs.writeFileSync(process.env.OBS_LOG, JSON.stringify({
  args: process.argv.slice(2),
  cwd: process.cwd(),
  disableFetch: process.env.OPENCODE_DISABLE_MODELS_FETCH,
  disableUpdate: process.env.OPENCODE_DISABLE_AUTOUPDATE,
  hasConfig: process.env.OPENCODE_CONFIG !== undefined,
  hasCodysseus: Object.keys(process.env).some((k) => k.startsWith('CODYSSEUS_')),
}));
if (process.env.OBS_MODE === 'json') {
  process.stdout.write(JSON.stringify([{ providerID: 'alpha', id: 'one', name: 'One', variants: [{ id: 'medium' }] }]));
} else if (process.env.OBS_MODE === 'fail') {
  process.stderr.write('boom');
  process.exit(1);
} else {
  process.stdout.write('alpha/one\\nother/ignored\\n');
}
`,
    );

    const inventory = makeInventory([['free-private', 'alpha/one']]);
    const outPlain = join(dir.path, 'plain-acp.json');
    const plainResult = runObserve(
      { inventory, fromCli: true, out: outPlain },
      {
        binary: okShim,
        env: {
          PATH: process.env.PATH ?? '',
          OBS_LOG: logPath,
          OBS_MODE: 'plain',
          OPENCODE_CONFIG: '/tmp/should-strip',
          CODYSSEUS_CLIENT: 'should-strip',
        },
      },
    );
    assert.equal(plainResult.report.source, 'from-cli');
    assert.equal(plainResult.report.written, true);
    assert.equal(plainResult.report.totals.matched, 1);
    assert.equal(plainResult.report.totals.excluded, 1);
    assert.deepEqual(plainResult.snapshot.groups['free-private'], [
      { id: 'alpha/one', name: 'alpha/one', efforts: [] },
    ]);

    const callLog = readJson(logPath) as Record<string, unknown>;
    assert.deepEqual(callLog.args, ['models', '--standalone']);
    assert.equal(callLog.disableFetch, 'true');
    assert.equal(callLog.disableUpdate, 'true');
    assert.equal(callLog.hasConfig, false);
    assert.equal(callLog.hasCodysseus, false);
    assert.equal(existsSync(String(callLog.cwd)), false);

    // JSON output from CLI also works.
    const jsonDump = dumpOpenCodeModelsFromCli({
      binary: okShim,
      env: { PATH: process.env.PATH ?? '', OBS_LOG: logPath, OBS_MODE: 'json' },
    });
    const jsonResult = runObserve({ inventory, rawModels: jsonDump, source: 'from-cli' });
    assert.deepEqual(jsonResult.snapshot.groups['free-private'], [
      { id: 'alpha/one', name: 'One', efforts: ['medium'] },
    ]);

    // Non-zero exit fails closed without writing --out.
    const failOut = join(dir.path, 'should-not-exist.json');
    assert.throws(
      () => runObserve(
        { inventory, fromCli: true, out: failOut },
        { binary: okShim, env: { PATH: process.env.PATH ?? '', OBS_LOG: logPath, OBS_MODE: 'fail' } },
      ),
      (err: unknown) => err instanceof ObserveError && err.code === 'cli-failed',
    );
    assert.equal(existsSync(failOut), false);

    // Missing binary fails closed with cli-failed (or opencode-unavailable if resolved).
    assert.throws(
      () => dumpOpenCodeModelsFromCli({ binary: join(dir.path, 'nonexistent-opencode'), env: { PATH: '' } }),
      (err: unknown) => err instanceof ObserveError && (err.code === 'opencode-unavailable' || err.code === 'cli-failed'),
    );
  } finally {
    dir.cleanup();
  }
});

test('CLI observe handles --help, --demo, --models-file, --from-cli, setup integration, and canary redaction', () => {
  const dir = makeTempDir('codysseus-observe-e2e-');
  try {
    // --help
    const help = spawnSync(process.execPath, [binPath, 'observe', '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /Codysseus local ACP observation snapshot exporter/);
    assert.equal(spawnSync(process.execPath, [binPath, 'observe', '--help', '--json'], { encoding: 'utf8' }).status, 2);

    // --demo matches examples/acp.example.json and passes parseAcp + projectProfiles
    const demoOut = join(dir.path, 'demo-acp.json');
    const demoJson = spawnSync(
      process.execPath,
      [binPath, 'observe', '--demo', '--out', demoOut, '--json'],
      { encoding: 'utf8' },
    );
    assert.equal(demoJson.status, 0, demoJson.stderr);
    assert.ok(!demoJson.stdout.includes('example-vendor/example-model'));
    assert.ok(!demoJson.stdout.includes(demoOut));
    const demoReport = JSON.parse(demoJson.stdout) as Record<string, unknown>;
    assert.equal(demoReport.mode, 'aggregate');
    assert.equal(demoReport.demo, true);
    assert.equal(demoReport.source, 'demo');
    assert.equal(demoReport.written, true);
    if (process.platform !== 'win32') {
      assert.equal(statSync(demoOut).mode & 0o777, 0o600);
    }
    const exampleAcp = readJson(join(root, 'examples', 'acp.example.json'));
    const writtenDemoAcp = readJson(demoOut);
    assert.deepEqual(parseAcp(writtenDemoAcp), parseAcp(exampleAcp));
    assert.deepEqual(
      buildObservedSnapshot(readJson(join(root, 'examples', 'inventory.json')), buildDemoObservedModels()),
      parseAcp(exampleAcp),
    );

    const demoText = spawnSync(process.execPath, [binPath, 'observe', '--demo'], { encoding: 'utf8' });
    assert.equal(demoText.status, 0, demoText.stderr);
    assert.ok(!demoText.stdout.includes('example-vendor'));
    assert.match(demoText.stdout, /observation is not entitlement/);

    // Real-input --models-file with distinct canaries + end-to-end setup preview check
    const canaryMatchedId = 'canary-prov-77/canary-model-match-91';
    const canaryExcludedId = 'canary-excl-88/canary-model-drop-92';
    const canaryName = 'CANARY_DISPLAY_NAME_93';
    const canaryEffort = 'medium';
    const canaryPathDir = join(dir.path, 'canary-dir-94');
    mkdirSync(canaryPathDir, { mode: 0o700 });

    const fixtures = makeSetupFixtures([['free-private', canaryMatchedId]], canaryEffort);
    const invPath = join(canaryPathDir, 'inventory.json');
    const catalogPath = join(canaryPathDir, 'catalog.json');
    const pricesPath = join(canaryPathDir, 'prices.json');
    const evidencePath = join(canaryPathDir, 'evidence.json');
    const modelsPath = join(canaryPathDir, 'models.json');
    const acpOutPath = join(canaryPathDir, 'acp.json');

    writeFileSync(invPath, JSON.stringify(fixtures.inventory));
    writeFileSync(catalogPath, JSON.stringify(fixtures.catalog));
    writeFileSync(pricesPath, JSON.stringify(fixtures.prices));
    writeFileSync(evidencePath, JSON.stringify(fixtures.evidence));
    writeFileSync(modelsPath, JSON.stringify([
      { providerID: 'canary-prov-77', id: 'canary-model-match-91', name: canaryName, variants: [{ id: canaryEffort }] },
      { providerID: 'canary-excl-88', id: 'canary-model-drop-92', name: 'Excluded Canary', variants: [{ id: 'high' }] },
    ]));

    const canaries = [
      'canary-prov-77',
      'canary-model-match-91',
      'canary-excl-88',
      'canary-model-drop-92',
      canaryName,
      'canary-dir-94',
      invPath,
      modelsPath,
      acpOutPath,
    ];

    const realJson = spawnSync(
      process.execPath,
      [binPath, 'observe', '--inventory', invPath, '--models-file', modelsPath, '--out', acpOutPath, '--json'],
      { encoding: 'utf8' },
    );
    assert.equal(realJson.status, 0, realJson.stderr);
    for (const canary of canaries) {
      assert.ok(!realJson.stdout.includes(canary), `stdout leaked canary: ${canary}`);
      assert.ok(!realJson.stderr.includes(canary), `stderr leaked canary: ${canary}`);
    }
    const realReport = JSON.parse(realJson.stdout) as { totals: Record<string, number>; written: boolean };
    assert.equal(realReport.written, true);
    assert.equal(realReport.totals.matched, 1);
    assert.equal(realReport.totals.excluded, 1);
    if (process.platform !== 'win32') {
      assert.equal(statSync(acpOutPath).mode & 0o777, 0o600);
    }

    // Feed written acp.json directly into setup preview and verify 0 blockers on free-private.
    const setupPreview = spawnSync(
      process.execPath,
      [
        binPath,
        'setup',
        'preview',
        '--catalog',
        catalogPath,
        '--inventory',
        invPath,
        '--prices',
        pricesPath,
        '--evidence',
        evidencePath,
        '--acp',
        acpOutPath,
        '--public-cleared',
        '--json',
      ],
      { encoding: 'utf8' },
    );
    assert.equal(setupPreview.status, 0, setupPreview.stderr);
    const setupSummary = JSON.parse(setupPreview.stdout) as {
      groups: { group: Group; choices: number; hasDefault: boolean; blockers: string[] }[];
    };
    const fp = setupSummary.groups.find((g) => g.group === 'free-private');
    assert.ok(fp !== undefined);
    assert.equal(fp.choices, 1);
    assert.equal(fp.hasDefault, true);
    assert.deepEqual(fp.blockers, []);

    // Text mode leak check
    const realText = spawnSync(
      process.execPath,
      [binPath, 'observe', '--inventory', invPath, '--models-file', modelsPath],
      { encoding: 'utf8' },
    );
    assert.equal(realText.status, 0, realText.stderr);
    for (const canary of canaries) {
      assert.ok(!realText.stdout.includes(canary), `text stdout leaked canary: ${canary}`);
      assert.ok(!realText.stderr.includes(canary), `text stderr leaked canary: ${canary}`);
    }

    // Error paths must also stay redacted.
    const badJsonPath = join(canaryPathDir, 'bad-models.json');
    writeFileSync(badJsonPath, `{ "${canaryName}" `);
    const badJsonRun = spawnSync(
      process.execPath,
      [binPath, 'observe', '--inventory', invPath, '--models-file', badJsonPath],
      { encoding: 'utf8' },
    );
    assert.equal(badJsonRun.status, 1);
    for (const canary of canaries) {
      assert.ok(!badJsonRun.stdout.includes(canary));
      assert.ok(!badJsonRun.stderr.includes(canary));
    }

    const missingRun = spawnSync(
      process.execPath,
      [binPath, 'observe', '--inventory', invPath, '--models-file', join(canaryPathDir, 'nope.json')],
      { encoding: 'utf8' },
    );
    assert.equal(missingRun.status, 1);
    assert.ok(!missingRun.stderr.includes('canary-dir-94'));

    if (process.platform !== 'win32') {
      const looseDir = join(canaryPathDir, 'loose');
      mkdirSync(looseDir, { mode: 0o700 });
      chmodSync(looseDir, 0o755);
      const looseRun = spawnSync(
        process.execPath,
        [binPath, 'observe', '--inventory', invPath, '--models-file', modelsPath, '--out', join(looseDir, 'acp.json')],
        { encoding: 'utf8' },
      );
      assert.equal(looseRun.status, 1);
      assert.ok(!looseRun.stderr.includes('canary-dir-94'));
      assert.ok(!looseRun.stderr.includes(canaryMatchedId));
    }

    // --from-cli via mock opencode in PATH with canary leak check
    const binDir = join(canaryPathDir, 'bin');
    mkdirSync(binDir, { mode: 0o700 });
    writeMockOpenCode(
      binDir,
      `process.stdout.write('${canaryMatchedId}\\n${canaryExcludedId}\\n');`,
    );
    const cliOutPath = join(canaryPathDir, 'from-cli-acp.json');
    const cliDumpRun = spawnSync(
      process.execPath,
      [binPath, 'observe', '--inventory', invPath, '--from-cli', '--out', cliOutPath, '--json'],
      { encoding: 'utf8', env: { ...process.env, PATH: `${binDir}:${process.env.PATH ?? ''}` } },
    );
    assert.equal(cliDumpRun.status, 0, cliDumpRun.stderr);
    for (const canary of canaries) {
      assert.ok(!cliDumpRun.stdout.includes(canary), `from-cli stdout leaked canary: ${canary}`);
      assert.ok(!cliDumpRun.stderr.includes(canary), `from-cli stderr leaked canary: ${canary}`);
    }
    const cliDumpReport = JSON.parse(cliDumpRun.stdout) as { source: string; totals: Record<string, number>; written: boolean };
    assert.equal(cliDumpReport.source, 'from-cli');
    assert.equal(cliDumpReport.written, true);
    assert.equal(cliDumpReport.totals.matched, 1);
    assert.equal(cliDumpReport.totals.excluded, 1);

    // Invalid flag combinations exit 2 with empty stdout.
    const badCombos: string[][] = [
      ['observe'],
      ['observe', '--inventory', invPath],
      ['observe', '--models-file', modelsPath],
      ['observe', '--inventory', invPath, '--models-file', modelsPath, '--from-cli'],
      ['observe', '--demo', '--inventory', invPath],
      ['observe', '--demo', '--models-file', modelsPath],
      ['observe', '--demo', '--from-cli'],
      ['observe', '--unknown-flag'],
    ];
    for (const combo of badCombos) {
      const res = spawnSync(process.execPath, [binPath, ...combo], { encoding: 'utf8' });
      assert.equal(res.status, 2, `expected exit 2 for: ${combo.join(' ')}`);
      assert.equal(res.stdout, '', `expected empty stdout for: ${combo.join(' ')}`);
    }
  } finally {
    dir.cleanup();
  }
});
