import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  DEFAULT_WARN_DAYS,
  parseOpenCodeVersion,
  runDoctor,
  type DoctorReport,
} from '../src/doctor.ts';
import {
  DESKTOP_ENV_OVERRIDES,
  PLUGIN_DIGEST,
  VERIFIED_VERSIONS,
  verifyPluginDigest,
} from '../src/sandbox.ts';
import { acpGroupTransactions, acpProfilesTransaction, desktopTransaction } from '../src/transaction.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const cliPath = join(root, 'src', 'cli.ts');
const pluginPath = join(root, 'adapters', 'devin-acp', 'index.js');

const FIXED_NOW_ISO = '2026-06-15T12:00:00Z';
const FIXED_NOW_MS = Date.parse(FIXED_NOW_ISO);

function makeTempDir(prefix = 'codysseus-doctor-', mode = 0o700) {
  const path = mkdtempSync(join(tmpdir(), prefix));
  chmodSync(path, mode);
  return {
    path,
    cleanup() {
      try {
        chmodSync(path, 0o700);
      } catch {
        // Already removed.
      }
      rmSync(path, { recursive: true, force: true });
    },
  };
}

function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (name.startsWith('OPENCODE_') || name.startsWith('CODYSSEUS_')) continue;
    env[name] = value;
  }
  return { ...env, ...extra };
}

function writeMockOpenCode(dir: string, versionOutput: string, exitCode = 0): string {
  const binPath = join(dir, 'opencode');
  const script = [
    '#!/bin/sh',
    `printf '%s\\n' ${JSON.stringify(versionOutput)}`,
    `exit ${exitCode}`,
    '',
  ].join('\n');
  writeFileSync(binPath, script, { mode: 0o755 });
  return binPath;
}

function runCli(args: readonly string[], env: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: cleanEnv(env),
  });
}

function validPrices(
  checkedAt: string,
  scope = 'synthetic test rates',
  id = 'alpha-vendor/model-a',
  request: string | number | null = '0',
) {
  return {
    checkedAt,
    scope,
    rows: [
      {
        group: 'free-private',
        id,
        source: 'https://example.com/pricing/model-a',
        classification: 'zero listed text rates',
        input: '0',
        output: 0,
        request,
      },
    ],
  };
}

function validEvidence(options: {
  checkedAt?: string;
  expiresAt?: string;
  resultCheckedAt?: string;
  id?: string;
  source?: string;
  omitExpiresAt?: boolean;
  omitCheckedAt?: boolean;
}) {
  const row: Record<string, unknown> = {
    group: 'free-private',
    id: options.id ?? 'alpha-vendor/model-a',
    version: 'v1',
    effort: 'medium',
    source: options.source ?? 'https://example.com/evidence/model-a',
    checks: {
      entitlement: true,
      costCoverage: true,
      hardStop: true,
      region: true,
      retention: true,
      training: true,
      tools: true,
      context: true,
    },
    roles: {
      lead: {
        kind: 'coding-agent',
        passed: 8,
        total: 10,
        source: 'https://example.com/results/model-a',
        checkedAt: options.resultCheckedAt ?? '2026-06-09T00:00:00Z',
      },
    },
  };
  if (!options.omitCheckedAt) {
    row.checkedAt = options.checkedAt ?? '2026-06-10T00:00:00Z';
  }
  if (!options.omitExpiresAt) {
    row.expiresAt = options.expiresAt ?? '2026-12-31T00:00:00Z';
  }
  return { version: 1, rows: [row] };
}

function findCheck(report: DoctorReport, id: string) {
  const check = report.checks.find((entry) => entry.id === id);
  assert.ok(check, `missing check: ${id}`);
  return check;
}

test('contract: sandbox VERIFIED_VERSIONS matches plugin and real plugin digest passes', () => {
  const pluginSource = readFileSync(pluginPath, 'utf8');
  const match = /const\s+VERIFIED_VERSIONS\s*=\s*\[([^\]]+)\];/.exec(pluginSource);
  assert.ok(match, 'VERIFIED_VERSIONS declaration not found in adapters/devin-acp/index.js');
  const pluginVersions = match[1]
    .split(',')
    .map((part) => part.trim().replace(/^['"]|['"]$/g, ''))
    .filter((part) => part.length > 0);
  assert.deepEqual([...VERIFIED_VERSIONS], pluginVersions);

  const check = verifyPluginDigest();
  assert.deepEqual(check, {
    ok: true,
    expected: PLUGIN_DIGEST,
    actual: PLUGIN_DIGEST,
  });
});

test('parseOpenCodeVersion handles supported outputs and rejects invalid strings', () => {
  assert.equal(parseOpenCodeVersion('opencode v2.6.7\n'), '2.6.7');
  assert.equal(parseOpenCodeVersion('2.6.6'), '2.6.6');
  assert.equal(parseOpenCodeVersion('v2.6.3'), '2.6.3');
  assert.equal(parseOpenCodeVersion('\n  opencode 2.6.7 (build 123)\n'), '2.6.7');
  assert.equal(parseOpenCodeVersion('2.6.7-rc.1'), '2.6.7-rc.1');
  assert.equal(parseOpenCodeVersion(''), null);
  assert.equal(parseOpenCodeVersion('   \n  '), null);
  assert.equal(parseOpenCodeVersion('/usr/local/bin/opencode canary-leak'), null);
  assert.equal(parseOpenCodeVersion('error: something failed'), null);
});

test('version check passes on verified versions and fails on missing, unverified, or unreadable', () => {
  const env = cleanEnv();

  for (const version of VERIFIED_VERSIONS) {
    const report = runDoctor({}, {
      binary: '/mock/opencode',
      env,
      now: FIXED_NOW_MS,
      readVersion: () => version,
    });
    const check = findCheck(report, 'opencode-version');
    assert.equal(check.status, 'pass');
    assert.equal(check.code, 'ok');
    assert.equal(check.details.version, version);
    assert.equal(check.details.verified, true);
    assert.equal(report.status, 'pass');
    assert.equal(JSON.stringify(report).includes('/mock/opencode'), false);
  }

  const missing = runDoctor({}, { binary: null, env, now: FIXED_NOW_MS });
  assert.equal(findCheck(missing, 'opencode-version').status, 'fail');
  assert.equal(findCheck(missing, 'opencode-version').code, 'opencode-unavailable');
  assert.equal(missing.status, 'fail');

  const unverified = runDoctor({}, {
    binary: '/mock/opencode',
    env,
    now: FIXED_NOW_MS,
    readVersion: () => '2.5.0',
  });
  assert.equal(findCheck(unverified, 'opencode-version').status, 'fail');
  assert.equal(findCheck(unverified, 'opencode-version').code, 'version-unverified');

  const unreadable = runDoctor({}, {
    binary: '/mock/opencode',
    env,
    now: FIXED_NOW_MS,
    readVersion: () => null,
  });
  assert.equal(findCheck(unreadable, 'opencode-version').status, 'fail');
  assert.equal(findCheck(unreadable, 'opencode-version').code, 'version-unreadable');

  // Verify fallback to .version file when --version exits non-zero.
  const binDir = makeTempDir('codysseus-doctor-bin-');
  try {
    const binPath = writeMockOpenCode(binDir.path, 'CANARY_CRASH_STDOUT', 1);
    writeFileSync(`${binPath}.version`, '2.6.7\n', 'utf8');
    const report = runDoctor({}, { binary: binPath, env, now: FIXED_NOW_MS });
    const check = findCheck(report, 'opencode-version');
    assert.equal(check.status, 'pass');
    assert.equal(check.details.version, '2.6.7');
    assert.equal(JSON.stringify(report).includes('CANARY_CRASH_STDOUT'), false);
    assert.equal(JSON.stringify(report).includes(binPath), false);
  } finally {
    binDir.cleanup();
  }
});

test('plugin integrity detects tampered and missing plugin files', () => {
  const dir = makeTempDir('codysseus-doctor-plugin-');
  try {
    const copied = join(dir.path, 'index.js');
    cpSync(pluginPath, copied);

    const okReport = runDoctor({}, {
      binary: '/mock/opencode',
      env: cleanEnv(),
      pluginFile: copied,
      readVersion: () => '2.6.7',
      now: FIXED_NOW_MS,
    });
    assert.equal(findCheck(okReport, 'plugin-integrity').status, 'pass');
    assert.equal(findCheck(okReport, 'plugin-integrity').code, 'ok');

    writeFileSync(copied, `${readFileSync(copied, 'utf8')}\n// tamper\n`, 'utf8');
    const tampered = runDoctor({}, {
      binary: '/mock/opencode',
      env: cleanEnv(),
      pluginFile: copied,
      readVersion: () => '2.6.7',
      now: FIXED_NOW_MS,
    });
    const tamperedCheck = findCheck(tampered, 'plugin-integrity');
    assert.equal(tamperedCheck.status, 'fail');
    assert.equal(tamperedCheck.code, 'plugin-digest-mismatch');
    assert.equal(tamperedCheck.details.matches, false);
    assert.equal(JSON.stringify(tampered).includes(copied), false);

    const missing = runDoctor({}, {
      binary: '/mock/opencode',
      env: cleanEnv(),
      pluginFile: join(dir.path, 'missing.js'),
      readVersion: () => '2.6.7',
      now: FIXED_NOW_MS,
    });
    const missingCheck = findCheck(missing, 'plugin-integrity');
    assert.equal(missingCheck.status, 'fail');
    assert.equal(missingCheck.code, 'plugin-unavailable');
    assert.equal(missingCheck.details.actualDigest, null);
  } finally {
    dir.cleanup();
  }
});

test('env override check reports names only and never values', () => {
  const cleanReport = runDoctor({}, {
    binary: '/mock/opencode',
    env: cleanEnv({ OPENCODE_DISABLE_AUTOUPDATE: 'true' }),
    readVersion: () => '2.6.7',
    now: FIXED_NOW_MS,
  });
  assert.equal(findCheck(cleanReport, 'env-overrides').status, 'pass');
  assert.deepEqual(findCheck(cleanReport, 'env-overrides').details.names, []);

  // Empty string still blocks because DESKTOP_ENV_OVERRIDES checks !== undefined.
  const emptyBlocking = runDoctor({}, {
    binary: '/mock/opencode',
    env: cleanEnv({ [DESKTOP_ENV_OVERRIDES[0]]: '' }),
    readVersion: () => '2.6.7',
    now: FIXED_NOW_MS,
  });
  assert.equal(findCheck(emptyBlocking, 'env-overrides').status, 'fail');
  assert.equal(findCheck(emptyBlocking, 'env-overrides').code, 'override-conflict');
  assert.deepEqual(findCheck(emptyBlocking, 'env-overrides').details.names, [DESKTOP_ENV_OVERRIDES[0]]);

  const canaryValue = 'SUPER_SECRET_ENV_VALUE_999';
  const blockingAndAdvisory = runDoctor({}, {
    binary: '/mock/opencode',
    env: cleanEnv({
      OPENCODE_CONFIG: canaryValue,
      OPENCODE_CUSTOM_CONFIG: canaryValue,
    }),
    readVersion: () => '2.6.7',
    now: FIXED_NOW_MS,
  });
  const check = findCheck(blockingAndAdvisory, 'env-overrides');
  assert.equal(check.status, 'fail');
  assert.equal(check.code, 'override-conflict');
  assert.deepEqual(check.details.names, ['OPENCODE_CONFIG', 'OPENCODE_CUSTOM_CONFIG']);
  assert.equal(JSON.stringify(blockingAndAdvisory).includes(canaryValue), false);

  const advisoryOnly = runDoctor({}, {
    binary: '/mock/opencode',
    env: cleanEnv({ OPENCODE_EXTRA_CONFIG_PATH: canaryValue }),
    readVersion: () => '2.6.7',
    now: FIXED_NOW_MS,
  });
  const advisoryCheck = findCheck(advisoryOnly, 'env-overrides');
  assert.equal(advisoryCheck.status, 'warn');
  assert.equal(advisoryCheck.code, 'config-env-present');
  assert.equal(advisoryOnly.status, 'warn');
  assert.equal(JSON.stringify(advisoryOnly).includes(canaryValue), false);
});

test('workspace hygiene detects mode, symlink, missing, global settings, override, unmanaged config, and stale lock', () => {
  const base = makeTempDir('codysseus-doctor-ws-');
  const wsClean = makeTempDir('codysseus-ws-clean-');
  const wsLoose = makeTempDir('codysseus-ws-loose-', 0o755);
  const wsManaged = makeTempDir('codysseus-ws-managed-');
  const wsUnmanaged = makeTempDir('codysseus-ws-unmanaged-');
  const wsJsonc = makeTempDir('codysseus-ws-jsonc-');
  const wsLock = makeTempDir('codysseus-ws-lock-');
  const xdg = makeTempDir('codysseus-xdg-');
  const prevXdg = process.env.XDG_CONFIG_HOME;

  try {
    const symlinkWs = join(base.path, 'ws-link');
    symlinkSync(wsClean.path, symlinkWs);

    const managedDoc = { desktop: '{}\n' };
    const managedReview = desktopTransaction.preview(wsManaged.path, managedDoc, 'binding-v1');
    desktopTransaction.apply(wsManaged.path, managedDoc, 'binding-v1', managedReview.digest, () => {});
    writeFileSync(join(wsUnmanaged.path, 'opencode.json'), '{}\n', { mode: 0o600 });
    writeFileSync(join(wsJsonc.path, 'opencode.jsonc'), '{}\n', { mode: 0o600 });
    writeFileSync(join(wsLock.path, '.codysseus.lock'), '', { mode: 0o600 });

    const fakeGlobal = join(xdg.path, 'opencode');
    chmodSync(xdg.path, 0o700);
    spawnSync('mkdir', ['-m', '700', fakeGlobal]);
    process.env.XDG_CONFIG_HOME = xdg.path;

    const deps = {
      binary: '/mock/opencode',
      env: cleanEnv(),
      readVersion: () => '2.6.7',
      now: FIXED_NOW_MS,
    };

    const pass = runDoctor({ workspaces: [wsClean.path, wsManaged.path] }, deps);
    assert.equal(findCheck(pass, 'workspace-hygiene').status, 'pass');
    assert.deepEqual(findCheck(pass, 'workspace-hygiene').details, {
      checked: 2,
      passed: 2,
      failed: 0,
      issues: [],
    });

    const loose = runDoctor({ workspaces: [wsLoose.path] }, deps);
    assert.equal(findCheck(loose, 'workspace-hygiene').code, 'insecure-mode');

    const link = runDoctor({ workspaces: [symlinkWs] }, deps);
    assert.equal(findCheck(link, 'workspace-hygiene').code, 'symlink');

    const missing = runDoctor({ workspaces: [join(base.path, 'does-not-exist')] }, deps);
    assert.equal(findCheck(missing, 'workspace-hygiene').code, 'missing-or-unreadable');

    const globalCheck = runDoctor({ workspaces: [fakeGlobal] }, deps);
    assert.equal(findCheck(globalCheck, 'workspace-hygiene').code, 'global-settings-forbidden');

    const unmanaged = runDoctor({ workspaces: [wsUnmanaged.path] }, deps);
    assert.equal(findCheck(unmanaged, 'workspace-hygiene').code, 'unmanaged-opencode-json');

    const override = runDoctor({ workspaces: [wsJsonc.path] }, deps);
    assert.equal(findCheck(override, 'workspace-hygiene').code, 'override-conflict');

    const staleLock = runDoctor({ workspaces: [wsLock.path] }, deps);
    assert.equal(findCheck(staleLock, 'workspace-hygiene').code, 'stale-lock');

    const multi = runDoctor({ workspaces: [wsClean.path, wsLoose.path, wsLock.path] }, deps);
    const multiCheck = findCheck(multi, 'workspace-hygiene');
    assert.equal(multiCheck.status, 'fail');
    assert.equal(multiCheck.details.checked, 3);
    assert.equal(multiCheck.details.passed, 1);
    assert.equal(multiCheck.details.failed, 2);
    assert.deepEqual(multiCheck.details.issues, ['insecure-mode', 'stale-lock']);

    // When --acp-dir is set, even a managed opencode.json inside a workspace conflicts.
    const acpDir = makeTempDir('codysseus-acp-clean-');
    try {
      const combined = runDoctor({ workspaces: [wsManaged.path], acpDir: acpDir.path }, deps);
      assert.equal(findCheck(combined, 'workspace-hygiene').code, 'override-conflict');
      assert.equal(findCheck(combined, 'acp-dir-hygiene').status, 'pass');
    } finally {
      acpDir.cleanup();
    }

    // Editing a managed opencode.json fails with concurrent-edit; invalid receipt fails with receipt-invalid.
    writeFileSync(join(wsManaged.path, 'opencode.json'), '{"edited":true}\n', { mode: 0o600 });
    assert.equal(findCheck(runDoctor({ workspaces: [wsManaged.path] }, deps), 'workspace-hygiene').code, 'concurrent-edit');
    writeFileSync(join(wsManaged.path, '.codysseus.json'), '{bad receipt\n', { mode: 0o600 });
    assert.equal(findCheck(runDoctor({ workspaces: [wsManaged.path] }, deps), 'workspace-hygiene').code, 'receipt-invalid');
  } finally {
    if (prevXdg === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = prevXdg;
    base.cleanup();
    wsClean.cleanup();
    wsLoose.cleanup();
    wsManaged.cleanup();
    wsUnmanaged.cleanup();
    wsJsonc.cleanup();
    wsLock.cleanup();
    xdg.cleanup();
  }
});

test('acp-dir hygiene validates 0700 dir, overrides, stale lock, profile modes, and receipts', () => {
  const acpDir = makeTempDir('codysseus-doctor-acp-');
  const deps = {
    binary: '/mock/opencode',
    env: cleanEnv(),
    readVersion: () => '2.6.7',
    now: FIXED_NOW_MS,
  };
  try {
    assert.equal(findCheck(runDoctor({ acpDir: acpDir.path }, deps), 'acp-dir-hygiene').status, 'pass');

    writeFileSync(join(acpDir.path, 'acp-free-private.json'), '{}\n', { mode: 0o600 });
    const unmanaged = findCheck(runDoctor({ acpDir: acpDir.path }, deps), 'acp-dir-hygiene');
    assert.equal(unmanaged.status, 'fail');
    assert.equal(unmanaged.code, 'unmanaged-acp-profile');

    rmSync(join(acpDir.path, 'acp-free-private.json'));
    const acpTx = acpGroupTransactions['free-private'];
    const acpDoc = { 'free-private': '{}\n' };
    const acpReview = acpTx.preview(acpDir.path, acpDoc, 'acp-binding-v1');
    acpTx.apply(acpDir.path, acpDoc, 'acp-binding-v1', acpReview.digest, () => {});
    assert.equal(findCheck(runDoctor({ acpDir: acpDir.path }, deps), 'acp-dir-hygiene').status, 'pass');

    chmodSync(join(acpDir.path, 'acp-free-private.json'), 0o644);
    const badMode = findCheck(runDoctor({ acpDir: acpDir.path }, deps), 'acp-dir-hygiene');
    assert.equal(badMode.status, 'fail');
    assert.ok((badMode.details.issues as string[]).includes('insecure-profile-mode'));
    assert.ok((badMode.details.issues as string[]).includes('concurrent-edit'));

    chmodSync(join(acpDir.path, 'acp-free-private.json'), 0o600);
    assert.equal(findCheck(runDoctor({ acpDir: acpDir.path }, deps), 'acp-dir-hygiene').status, 'pass');

    writeFileSync(join(acpDir.path, 'acp-free-private.json'), '{"edited":true}\n', { mode: 0o600 });
    const edited = findCheck(runDoctor({ acpDir: acpDir.path }, deps), 'acp-dir-hygiene');
    assert.equal(edited.status, 'fail');
    assert.equal(edited.code, 'concurrent-edit');
    writeFileSync(join(acpDir.path, 'acp-free-private.json'), '{}\n', { mode: 0o600 });

    writeFileSync(join(acpDir.path, 'opencode.json'), '{}\n', { mode: 0o600 });
    const override = findCheck(runDoctor({ acpDir: acpDir.path }, deps), 'acp-dir-hygiene');
    assert.equal(override.status, 'fail');
    assert.equal(override.code, 'override-conflict');

    rmSync(join(acpDir.path, 'opencode.json'));
    writeFileSync(join(acpDir.path, '.codysseus.lock'), '', { mode: 0o600 });
    const lock = findCheck(runDoctor({ acpDir: acpDir.path }, deps), 'acp-dir-hygiene');
    assert.equal(lock.status, 'fail');
    assert.equal(lock.code, 'stale-lock');
  } finally {
    acpDir.cleanup();
  }

  // Cross-mode switch: all-3 -> rollback -> single-group apply passes; edit fails.
  const allToGroup = makeTempDir('codysseus-doctor-acp-a2g-');
  try {
    const allDocs = {
      'free-private': '{}\n',
      'free-public': '{}\n',
      'included-private': '{}\n',
    };
    const rAll = acpProfilesTransaction.preview(allToGroup.path, allDocs, 'all-binding-v1');
    const undoAll = acpProfilesTransaction.apply(allToGroup.path, allDocs, 'all-binding-v1', rAll.digest, () => {});
    assert.ok(undoAll);
    acpProfilesTransaction.rollback(allToGroup.path, undoAll);

    const fpTx = acpGroupTransactions['free-private'];
    const fpDoc = { 'free-private': '{"mode":"single"}\n' };
    const rFp = fpTx.preview(allToGroup.path, fpDoc, 'fp-binding-v1');
    fpTx.apply(allToGroup.path, fpDoc, 'fp-binding-v1', rFp.digest, () => {});

    const switched = findCheck(runDoctor({ acpDir: allToGroup.path }, deps), 'acp-dir-hygiene');
    assert.equal(switched.status, 'pass');
    assert.equal(switched.code, 'ok');

    writeFileSync(join(allToGroup.path, 'acp-free-private.json'), '{"edited":true}\n', { mode: 0o600 });
    const edited = findCheck(runDoctor({ acpDir: allToGroup.path }, deps), 'acp-dir-hygiene');
    assert.equal(edited.status, 'fail');
    assert.equal(edited.code, 'concurrent-edit');
  } finally {
    allToGroup.cleanup();
  }

  // Cross-mode switch: single-group -> rollback -> all-3 apply passes; edit fails.
  const groupToAll = makeTempDir('codysseus-doctor-acp-g2a-');
  try {
    const fpTx = acpGroupTransactions['free-private'];
    const fpDoc = { 'free-private': '{"mode":"single"}\n' };
    const rFp = fpTx.preview(groupToAll.path, fpDoc, 'fp-binding-v1');
    const undoFp = fpTx.apply(groupToAll.path, fpDoc, 'fp-binding-v1', rFp.digest, () => {});
    assert.ok(undoFp);
    fpTx.rollback(groupToAll.path, undoFp);

    const allDocs = {
      'free-private': '{"mode":"all"}\n',
      'free-public': '{"mode":"all"}\n',
      'included-private': '{"mode":"all"}\n',
    };
    const rAll = acpProfilesTransaction.preview(groupToAll.path, allDocs, 'all-binding-v1');
    acpProfilesTransaction.apply(groupToAll.path, allDocs, 'all-binding-v1', rAll.digest, () => {});

    const switched = findCheck(runDoctor({ acpDir: groupToAll.path }, deps), 'acp-dir-hygiene');
    assert.equal(switched.status, 'pass');
    assert.equal(switched.code, 'ok');

    writeFileSync(join(groupToAll.path, 'acp-free-public.json'), '{"edited":true}\n', { mode: 0o600 });
    const edited = findCheck(runDoctor({ acpDir: groupToAll.path }, deps), 'acp-dir-hygiene');
    assert.equal(edited.status, 'fail');
    assert.equal(edited.code, 'concurrent-edit');
  } finally {
    groupToAll.cleanup();
  }
});

test('prices freshness and evidence expiry handle pass, warn-days, stale, future, expired, and invalid files', () => {
  const dir = makeTempDir('codysseus-doctor-sidecars-');
  const deps = {
    binary: '/mock/opencode',
    env: cleanEnv(),
    readVersion: () => '2.6.7',
    now: FIXED_NOW_MS,
  };
  try {
    const freshPrices = join(dir.path, 'prices-fresh.json');
    const incompletePrices = join(dir.path, 'prices-incomplete.json');
    const stalePrices = join(dir.path, 'prices-stale.json');
    const futurePrices = join(dir.path, 'prices-future.json');
    const badJson = join(dir.path, 'bad.json');
    const badSchema = join(dir.path, 'bad-schema.json');

    writeFileSync(freshPrices, JSON.stringify(validPrices('2026-06-10T00:00:00Z')));
    writeFileSync(incompletePrices, JSON.stringify(validPrices('2026-06-10T00:00:00Z', 'synthetic', 'alpha-vendor/model-a', null)));
    writeFileSync(stalePrices, JSON.stringify(validPrices('2026-05-01T00:00:00Z')));
    writeFileSync(futurePrices, JSON.stringify(validPrices('2026-06-20T00:00:00Z')));
    writeFileSync(badJson, '{not json');
    writeFileSync(badSchema, JSON.stringify({ checkedAt: '2026-06-10', scope: 'x', rows: 'nope' }));

    assert.equal(findCheck(runDoctor({ prices: freshPrices }, deps), 'prices-freshness').status, 'pass');
    const incomplete = findCheck(runDoctor({ prices: incompletePrices }, deps), 'prices-freshness');
    assert.equal(incomplete.status, 'warn');
    assert.equal(incomplete.code, 'prices-incomplete');
    assert.equal((incomplete.details.kinds as Record<string, number>).incomplete, 1);
    const stale = findCheck(runDoctor({ prices: stalePrices }, deps), 'prices-freshness');
    assert.equal(stale.status, 'warn');
    assert.equal(stale.code, 'prices-stale');
    assert.equal(findCheck(runDoctor({ prices: stalePrices, warnDays: 60 }, deps), 'prices-freshness').status, 'pass');
    assert.equal(findCheck(runDoctor({ prices: futurePrices }, deps), 'prices-freshness').code, 'prices-future');
    assert.equal(findCheck(runDoctor({ prices: badJson }, deps), 'prices-freshness').code, 'invalid-json');
    assert.equal(findCheck(runDoctor({ prices: badSchema }, deps), 'prices-freshness').code, 'invalid-schema');
    assert.equal(
      findCheck(runDoctor({ prices: join(dir.path, 'missing-prices.json') }, deps), 'prices-freshness').code,
      'file-unreadable',
    );

    const okEvidence = join(dir.path, 'ev-ok.json');
    const soonEvidence = join(dir.path, 'ev-soon.json');
    const expiredEvidence = join(dir.path, 'ev-expired.json');
    const futureEvidence = join(dir.path, 'ev-future.json');
    const missingExpEvidence = join(dir.path, 'ev-missing-exp.json');
    const missingCheckedAtEvidence = join(dir.path, 'ev-missing-checked.json');
    const olderThanPriceEvidence = join(dir.path, 'ev-older.json');

    writeFileSync(okEvidence, JSON.stringify(validEvidence({ expiresAt: '2026-07-30T00:00:00Z' })));
    writeFileSync(soonEvidence, JSON.stringify(validEvidence({ expiresAt: '2026-06-25T12:00:00Z' })));
    writeFileSync(expiredEvidence, JSON.stringify(validEvidence({ expiresAt: '2026-06-15T12:00:00Z' })));
    writeFileSync(futureEvidence, JSON.stringify(validEvidence({ checkedAt: '2026-06-16T00:00:00Z' })));
    writeFileSync(missingExpEvidence, JSON.stringify(validEvidence({ omitExpiresAt: true })));
    writeFileSync(missingCheckedAtEvidence, JSON.stringify(validEvidence({ omitCheckedAt: true, expiresAt: '2026-07-30T00:00:00Z' })));
    writeFileSync(olderThanPriceEvidence, JSON.stringify(validEvidence({ checkedAt: '2026-06-09T12:00:00Z' })));

    assert.equal(DEFAULT_WARN_DAYS, 14);
    assert.equal(findCheck(runDoctor({ evidence: okEvidence }, deps), 'evidence-expiry').status, 'pass');

    const soonDefault = findCheck(runDoctor({ evidence: soonEvidence }, deps), 'evidence-expiry');
    assert.equal(soonDefault.status, 'warn');
    assert.equal(soonDefault.code, 'evidence-expiring-soon');
    assert.equal(soonDefault.details.expiringSoon, 1);

    const soonNarrowWindow = findCheck(runDoctor({ evidence: soonEvidence, warnDays: 5 }, deps), 'evidence-expiry');
    assert.equal(soonNarrowWindow.status, 'pass');

    assert.equal(findCheck(runDoctor({ evidence: expiredEvidence }, deps), 'evidence-expiry').code, 'evidence-expired');
    assert.equal(findCheck(runDoctor({ evidence: futureEvidence }, deps), 'evidence-expiry').code, 'evidence-future');
    assert.equal(findCheck(runDoctor({ evidence: missingExpEvidence }, deps), 'evidence-expiry').code, 'evidence-incomplete');
    const missingChecked = findCheck(runDoctor({ evidence: missingCheckedAtEvidence }, deps), 'evidence-expiry');
    assert.equal(missingChecked.status, 'warn');
    assert.equal(missingChecked.code, 'evidence-incomplete');
    assert.equal(missingChecked.details.missingCheckedAt, 1);

    const older = findCheck(runDoctor({ prices: freshPrices, evidence: olderThanPriceEvidence }, deps), 'evidence-expiry');
    assert.equal(older.status, 'warn');
    assert.equal(older.code, 'evidence-stale-before-price');

    // Future-dated prices must not falsely flag valid evidence as stale-before-price.
    const withFuturePrice = runDoctor({ prices: futurePrices, evidence: okEvidence }, deps);
    assert.equal(findCheck(withFuturePrice, 'prices-freshness').code, 'prices-future');
    const evWithFuturePrice = findCheck(withFuturePrice, 'evidence-expiry');
    assert.equal(evWithFuturePrice.status, 'pass');
    assert.equal(evWithFuturePrice.details.staleBeforePrice, 0);
  } finally {
    dir.cleanup();
  }
});

test('CLI handles help, invalid args, pass/warn/fail exit codes, read-only guarantee, and zero canary leaks', () => {
  const help = runCli(['doctor', '--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Codysseus offline preflight doctor/);

  assert.equal(runCli(['doctor', '--unknown']).status, 2);
  assert.equal(runCli(['doctor', '--warn-days', '-1']).status, 2);
  assert.equal(runCli(['doctor', '--warn-days', 'abc']).status, 2);
  assert.equal(runCli(['doctor', '--warn-days', '99999']).status, 2);
  assert.equal(runCli(['doctor', '--help', '--json']).status, 2);

  const binDir = makeTempDir('codysseus-cli-bin-');
  const wsDir = makeTempDir('codysseus-CANARY_WS_PATH-');
  const acpDir = makeTempDir('codysseus-CANARY_ACP_PATH-');
  const dataDir = makeTempDir('codysseus-CANARY_DATA_PATH-');
  try {
    writeMockOpenCode(binDir.path, 'opencode v2.6.7', 0);
    const pricesPath = join(dataDir.path, 'CANARY_PRICES_FILE.json');
    const evidencePath = join(dataDir.path, 'CANARY_EVIDENCE_FILE.json');
    const canaryScope = 'CANARY_PRICE_SCOPE_777';
    const canaryModel = 'CANARY_VENDOR/CANARY_MODEL_888';
    const canarySource = 'https://example.com/CANARY_SOURCE_URL_555';
    const canaryEnvVal = 'CANARY_ENV_SECRET_444';

    const futureDate = new Date(Date.now() + 90 * 86_400_000).toISOString();
    const soonDate = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();

    writeFileSync(pricesPath, JSON.stringify(validPrices(yesterday, canaryScope, canaryModel)));
    writeFileSync(
      evidencePath,
      JSON.stringify(validEvidence({
        checkedAt: yesterday,
        resultCheckedAt: yesterday,
        expiresAt: futureDate,
        id: canaryModel,
        source: canarySource,
      })),
    );

    const wsBefore = readdirSync(wsDir.path);
    const acpBefore = readdirSync(acpDir.path);

    const passRes = runCli([
      'doctor',
      '--workspace', wsDir.path,
      '--acp-dir', acpDir.path,
      '--prices', pricesPath,
      '--evidence', evidencePath,
      '--json',
    ], { PATH: `${binDir.path}:/usr/bin:/bin` });
    assert.equal(passRes.status, 0, passRes.stderr);
    const passJson = JSON.parse(passRes.stdout) as DoctorReport;
    assert.equal(passJson.mode, 'aggregate');
    assert.equal(passJson.status, 'pass');
    assert.deepEqual(readdirSync(wsDir.path), wsBefore);
    assert.deepEqual(readdirSync(acpDir.path), acpBefore);

    // Warning (expiring-soon evidence) still exits 0.
    writeFileSync(
      evidencePath,
      JSON.stringify(validEvidence({
        checkedAt: yesterday,
        resultCheckedAt: yesterday,
        expiresAt: soonDate,
        id: canaryModel,
        source: canarySource,
      })),
    );
    const warnRes = runCli([
      'doctor',
      '--workspace', wsDir.path,
      '--acp-dir', acpDir.path,
      '--prices', pricesPath,
      '--evidence', evidencePath,
      '--warn-days', '14',
    ], { PATH: `${binDir.path}:/usr/bin:/bin` });
    assert.equal(warnRes.status, 0, warnRes.stderr);
    assert.match(warnRes.stdout, /evidence-expiring-soon/);

    // Hard fail (env override) exits 1 and leaks zero canaries in text or JSON.
    const failRes = runCli([
      'doctor',
      '--workspace', wsDir.path,
      '--acp-dir', acpDir.path,
      '--prices', pricesPath,
      '--evidence', evidencePath,
      '--json',
    ], {
      PATH: `${binDir.path}:/usr/bin:/bin`,
      OPENCODE_CONFIG: canaryEnvVal,
    });
    assert.equal(failRes.status, 1);
    const combinedOutput = [
      passRes.stdout,
      passRes.stderr,
      warnRes.stdout,
      warnRes.stderr,
      failRes.stdout,
      failRes.stderr,
    ].join('\n');
    for (const canary of [
      wsDir.path,
      acpDir.path,
      pricesPath,
      evidencePath,
      'CANARY_WS_PATH',
      'CANARY_ACP_PATH',
      'CANARY_DATA_PATH',
      'CANARY_PRICES_FILE',
      'CANARY_EVIDENCE_FILE',
      canaryScope,
      canaryModel,
      canarySource,
      canaryEnvVal,
    ]) {
      assert.equal(combinedOutput.includes(canary), false, `leaked canary: ${canary}`);
    }

    // Hard fail on unverified binary version exits 1.
    writeMockOpenCode(binDir.path, 'opencode v1.0.0', 0);
    const unverifiedRes = runCli(['doctor', '--json'], { PATH: `${binDir.path}:/usr/bin:/bin` });
    assert.equal(unverifiedRes.status, 1);
    assert.equal((JSON.parse(unverifiedRes.stdout) as DoctorReport).status, 'fail');
  } finally {
    binDir.cleanup();
    wsDir.cleanup();
    acpDir.cleanup();
    dataDir.cleanup();
  }
});
