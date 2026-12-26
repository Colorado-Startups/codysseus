import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkgPath = join(root, 'package.json');
const binPath = join(root, 'bin', 'codysseus.mjs');
const cliPath = join(root, 'src', 'cli.ts');

const EXPECTED_DESCRIPTION =
  'Offline catalog preview, evidence-bound model ranking, and reversible desktop routing CLI for Devin ACP and OpenCode Desktop';
const EXPECTED_EXPORTS: Record<string, string> = {
  '.': './src/index.ts',
  './catalog': './src/catalog.ts',
  './rank': './src/rank.ts',
  './setup': './src/setup.ts',
  './team': './src/team.ts',
  './doctor': './src/doctor.ts',
};
const EXPECTED_FILES = ['bin/', 'src/', 'adapters/', 'examples/', 'LICENSE', 'README.md'];
const ALLOWLISTED_PATH = /^(?:(?:bin|src|adapters|examples)\/|LICENSE$|README\.md$|package\.json$)/;

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

function npmCommand(): string {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm';
}

type PackFileEntry = { path: string; size?: number; mode?: number };
type PackManifest = { files: PackFileEntry[] };

function parsePackManifest(raw: string): PackManifest {
  const parsed = JSON.parse(raw) as unknown;
  // npm 11 returns an array of pack entries; npm 12 returns an object keyed by package name.
  if (Array.isArray(parsed)) {
    assert.ok(parsed.length > 0, 'npm pack JSON array should not be empty');
    return parsed[0] as PackManifest;
  }
  assert.ok(parsed !== null && typeof parsed === 'object', 'npm pack JSON should be an object or array');
  const record = parsed as Record<string, unknown>;
  const entry = record.codysseus ?? Object.values(record)[0];
  assert.ok(entry !== null && typeof entry === 'object', 'npm pack JSON should contain a package entry');
  return entry as PackManifest;
}

test('package.json metadata and zero-dependency guardrails', () => {
  const pkg = readJson(pkgPath) as Record<string, unknown>;

  assert.equal(pkg.name, 'codysseus');
  assert.equal(pkg.private, true);
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.license, 'Apache-2.0');
  assert.equal(pkg.description, EXPECTED_DESCRIPTION);
  assert.deepEqual(pkg.engines, { node: '>=24' });

  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);

  assert.deepEqual(pkg.bin, { codysseus: 'bin/codysseus.mjs' });
  assert.ok(existsSync(binPath), 'bin/codysseus.mjs must exist');
  const binContent = readFileSync(binPath, 'utf8');
  assert.ok(binContent.startsWith('#!/usr/bin/env node\n'), 'bin/codysseus.mjs must start with node shebang');
  if (process.platform !== 'win32') {
    assert.notEqual(statSync(binPath).mode & 0o111, 0, 'bin/codysseus.mjs must be executable');
  }

  assert.deepEqual(pkg.exports, EXPECTED_EXPORTS);
  for (const [subpath, target] of Object.entries(EXPECTED_EXPORTS)) {
    assert.ok(existsSync(join(root, target)), `export target for ${subpath} (${target}) must exist`);
  }

  assert.deepEqual(pkg.files, EXPECTED_FILES);
  assert.deepEqual(pkg.repository, {
    type: 'git',
    url: 'git+https://github.com/Colorado-Startups/codysseus.git',
  });
  assert.equal(pkg.homepage, 'https://github.com/Colorado-Startups/codysseus#readme');
  assert.deepEqual(pkg.bugs, {
    url: 'https://github.com/Colorado-Startups/codysseus/issues',
  });

  assert.ok(Array.isArray(pkg.keywords) && pkg.keywords.length > 0);
  for (const keyword of pkg.keywords) {
    assert.equal(typeof keyword, 'string');
    assert.ok(keyword.length > 0 && keyword === keyword.toLowerCase(), `keyword must be non-empty lowercase: ${keyword}`);
  }
});

test('executable bin/codysseus.mjs runs CLI subcommands and is cwd-independent', () => {
  const outsideCwd = tmpdir();
  const binDemo = spawnSync(process.execPath, [binPath, '--demo', '--json'], {
    cwd: outsideCwd,
    encoding: 'utf8',
  });
  assert.equal(binDemo.status, 0, binDemo.stderr);

  const cliDemo = spawnSync(process.execPath, [cliPath, '--demo', '--json'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(cliDemo.status, 0, cliDemo.stderr);
  assert.deepEqual(JSON.parse(binDemo.stdout), JSON.parse(cliDemo.stdout));

  if (process.platform !== 'win32') {
    const shebangHelp = spawnSync(binPath, ['--help'], {
      cwd: outsideCwd,
      encoding: 'utf8',
    });
    assert.equal(shebangHelp.status, 0, shebangHelp.stderr);
    assert.match(shebangHelp.stdout, /Codysseus offline catalog preview/);
  }

  const rankDemo = spawnSync(process.execPath, [binPath, 'rank', '--demo', '--json'], {
    cwd: outsideCwd,
    encoding: 'utf8',
  });
  assert.equal(rankDemo.status, 0, rankDemo.stderr);
  const rankOutput = JSON.parse(rankDemo.stdout) as Record<string, unknown>;
  assert.ok(Array.isArray(rankOutput.picks));
  assert.ok(Array.isArray(rankOutput.rows));

  const setupDemo = spawnSync(
    process.execPath,
    [binPath, 'setup', 'preview', '--demo', '--public-cleared', '--json'],
    { cwd: outsideCwd, encoding: 'utf8' },
  );
  assert.equal(setupDemo.status, 0, setupDemo.stderr);
  const profiles = JSON.parse(setupDemo.stdout) as unknown[];
  assert.equal(profiles.length, 3);

  const doctorHelp = spawnSync(process.execPath, [binPath, 'doctor', '--help'], {
    cwd: outsideCwd,
    encoding: 'utf8',
  });
  assert.equal(doctorHelp.status, 0, doctorHelp.stderr);
  assert.match(doctorHelp.stdout, /Codysseus offline preflight doctor/);

  const invalid = spawnSync(process.execPath, [binPath, '--not-a-flag'], {
    cwd: outsideCwd,
    encoding: 'utf8',
  });
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, '');
});

test('public ESM package self-imports expose stable API and block internal subpaths', async () => {
  const pkg = await import('codysseus');
  const expectedFunctions = [
    'assembleCatalog',
    'assembleCatalogDetailed',
    'parseRanking',
    'rank',
    'projectProfiles',
    'previewWorkspace',
    'applyWorkspace',
    'rollbackWorkspace',
    'previewTeamWorkspace',
    'applyTeamWorkspace',
    'rollbackTeamWorkspace',
    'previewAcpProfiles',
    'applyAcpProfiles',
    'rollbackAcpProfiles',
    'createTeam',
    'createTeamGate',
    'parseTeamRoster',
    'parseWorker',
    'runTeamDriver',
    'runDoctor',
    'verifyPluginDigest',
  ] as const;
  for (const name of expectedFunctions) {
    assert.equal(typeof pkg[name], 'function', `expected function export: ${name}`);
  }

  for (const errorName of ['InputError', 'SandboxError', 'TransactionError', 'TeamRunError'] as const) {
    assert.equal(typeof pkg[errorName], 'function', `expected error class export: ${errorName}`);
    assert.ok(pkg[errorName].prototype instanceof Error, `${errorName} must extend Error`);
  }

  assert.match(pkg.PLUGIN_DIGEST, /^[0-9a-f]{64}$/);
  assert.ok(Array.isArray(pkg.VERIFIED_VERSIONS) && pkg.VERIFIED_VERSIONS.length > 0);
  assert.ok(Array.isArray(pkg.INVENTORY_GROUPS) && pkg.INVENTORY_GROUPS.length === 3);
  assert.ok(Array.isArray(pkg.CHECKS) && pkg.CHECKS.length > 0);
  assert.ok(Array.isArray(pkg.ROLES) && pkg.ROLES.length === 3);

  const catalogMod = await import('codysseus/catalog');
  const rankMod = await import('codysseus/rank');
  const setupMod = await import('codysseus/setup');
  const teamMod = await import('codysseus/team');
  const doctorMod = await import('codysseus/doctor');

  assert.equal(catalogMod.assembleCatalog, pkg.assembleCatalog);
  assert.equal(catalogMod.assembleCatalogDetailed, pkg.assembleCatalogDetailed);
  assert.equal(rankMod.rank, pkg.rank);
  assert.equal(setupMod.projectProfiles, pkg.projectProfiles);
  assert.equal(teamMod.createTeam, pkg.createTeam);
  assert.equal(teamMod.createTeamGate, pkg.createTeamGate);
  assert.equal(teamMod.parseTeamRoster, pkg.parseTeamRoster);
  assert.equal(doctorMod.runDoctor, pkg.runDoctor);

  const catalog = pkg.assembleCatalog({
    pylonPlans: readJson(join(root, 'examples', 'pylon', 'plans.json')),
    pylonLogins: readJson(join(root, 'examples', 'pylon', 'logins.json')),
    perks: readJson(join(root, 'examples', 'perks.json')),
    perkules: readJson(join(root, 'examples', 'perkules.json')),
    mine: readJson(join(root, 'examples', 'mine.example.json')),
    inventory: readJson(join(root, 'examples', 'inventory.json')),
  });
  const prices = readJson(join(root, 'examples', 'prices.example.json'));
  const evidence = readJson(join(root, 'examples', 'evidence.example.json'));
  const ranked = pkg.rank(pkg.parseRanking(catalog, prices, evidence));
  assert.ok(ranked.rows.length > 0);
  assert.ok(ranked.picks.length > 0);

  const profiles = pkg.projectProfiles(
    {
      catalog,
      inventory: readJson(join(root, 'examples', 'inventory.json')),
      prices: readJson(join(root, 'examples', 'setup-prices.example.json')),
      evidence: readJson(join(root, 'examples', 'setup-evidence.example.json')),
      acp: readJson(join(root, 'examples', 'acp.example.json')),
    },
    { publicCleared: true },
  );
  assert.deepEqual(
    profiles.map((profile) => profile.group),
    ['free-private', 'free-public', 'included-private'],
  );

  const internalCli: string = 'codysseus/src/cli.ts';
  const internalSandbox: string = 'codysseus/sandbox';
  await assert.rejects(() => import(internalCli), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  await assert.rejects(() => import(internalSandbox), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
});

test('npm pack --dry-run allowlist excludes tests, repo meta, and private files', () => {
  const packed = spawnSync(npmCommand(), ['pack', '--dry-run', '--json'], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  assert.equal(packed.status, 0, packed.stderr);
  const manifest = parsePackManifest(packed.stdout);
  assert.ok(Array.isArray(manifest.files) && manifest.files.length > 0);

  const paths = manifest.files.map((entry) => entry.path);
  for (const filePath of paths) {
    assert.match(filePath, ALLOWLISTED_PATH, `unexpected file in npm tarball: ${filePath}`);
  }

  const requiredFiles = [
    'bin/codysseus.mjs',
    'src/index.ts',
    'src/cli.ts',
    'src/catalog.ts',
    'src/rank.ts',
    'src/setup.ts',
    'src/sandbox.ts',
    'src/team.ts',
    'src/team-run.ts',
    'src/doctor.ts',
    'src/transaction.ts',
    'src/types.ts',
    'adapters/devin-acp/index.js',
    'LICENSE',
    'README.md',
    'package.json',
  ];
  for (const required of requiredFiles) {
    assert.ok(paths.includes(required), `missing required file in npm tarball: ${required}`);
  }

  const forbiddenPrefixes = ['tests/', '.github/', 'local/', 'reports/'];
  const forbiddenExact = new Set([
    'AGENTS.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    'tsconfig.json',
    'package-lock.json',
    '.gitignore',
    '.DS_Store',
    'mine.json',
    'inventory.json',
    'prices.json',
    'catalog.json',
    'evidence.json',
    'reconciliation.json',
  ]);
  for (const filePath of paths) {
    for (const prefix of forbiddenPrefixes) {
      assert.ok(!filePath.startsWith(prefix), `forbidden path prefix in tarball: ${filePath}`);
    }
    assert.ok(!forbiddenExact.has(filePath), `forbidden file in tarball: ${filePath}`);
    assert.ok(!/(?:^|\/)\.env/.test(filePath), `forbidden env file in tarball: ${filePath}`);
    assert.ok(!/(?:^|\/)\.codysseus/.test(filePath), `forbidden receipt/lock file in tarball: ${filePath}`);
    assert.ok(!filePath.endsWith('.DS_Store'), `forbidden .DS_Store in tarball: ${filePath}`);
  }

  if (process.platform !== 'win32') {
    const binEntry = manifest.files.find((entry) => entry.path === 'bin/codysseus.mjs');
    assert.ok(binEntry !== undefined);
    if (typeof binEntry.mode === 'number') {
      assert.notEqual(binEntry.mode & 0o111, 0, 'bin/codysseus.mjs must keep executable bits in tarball');
    }
  }
});
