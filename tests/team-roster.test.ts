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
import { InputError } from '../adapters/public.ts';
import { previewTeamWorkspace } from '../src/sandbox.ts';
import { projectProfiles, type ProjectionInputs } from '../src/setup.ts';
import { createTeam, parseTeamRoster } from '../src/team.ts';
import {
  parseFamilyMetadata,
  planTeamRoster,
  runTeamRoster,
  TeamRosterError,
  validateTeamRosterOutputPath,
  writeTeamRosterAtomic0600,
  type ModelFamilyEntry,
} from '../src/team-roster.ts';
import { CHECKS, type Group, type Role } from '../src/types.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const binPath = join(root, 'bin', 'codysseus.mjs');
const FIXED_NOW = Date.parse('2026-06-01T00:00:00Z');

type RoleScore = { passed: number; total: number; kind?: 'coding-agent' | 'role' | 'synthetic' };
type ModelSpec = {
  group: Group;
  id: string;
  version: string;
  effort: string;
  roles: Partial<Record<Role, RoleScore>>;
  family?: string;
  pool?: string;
  observedEfforts?: string[];
};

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

function makeInputs(specs: readonly ModelSpec[], includeAcp = true): {
  inputs: ProjectionInputs;
  families: { version: 1; models: ModelFamilyEntry[] };
} {
  const inventoryGroups: Record<Group, string[]> = {
    'free-private': [],
    'free-public': [],
    'included-private': [],
  };
  const acpGroups: Record<Group, { id: string; name: string; efforts: string[] }[]> = {
    'free-private': [],
    'free-public': [],
    'included-private': [],
  };
  const listings: { group: Group; id: string; access: 'unverified' }[] = [];
  const priceRows: unknown[] = [];
  const evidenceRows: unknown[] = [];
  const models: ModelFamilyEntry[] = [];
  const allChecks = Object.fromEntries(CHECKS.map((check) => [check, true]));

  for (const spec of specs) {
    listings.push({ group: spec.group, id: spec.id, access: 'unverified' });
    inventoryGroups[spec.group].push(spec.id);
    acpGroups[spec.group].push({
      id: spec.id,
      name: `Name ${spec.id}`,
      efforts: spec.observedEfforts ?? [spec.effort],
    });
    priceRows.push({
      group: spec.group,
      id: spec.id,
      source: 'https://example.com/pricing',
      classification: 'zero listed text rates',
      input: '0',
      output: '0',
      request: '0',
    });
    const roles: Record<string, unknown> = {};
    for (const [role, score] of Object.entries(spec.roles)) {
      if (score === undefined) continue;
      roles[role] = {
        kind: score.kind ?? 'role',
        passed: score.passed,
        total: score.total,
        source: `https://example.com/results/${role}`,
        checkedAt: '2026-01-02T00:00:00Z',
      };
    }
    evidenceRows.push({
      group: spec.group,
      id: spec.id,
      version: spec.version,
      effort: spec.effort,
      source: 'https://example.com/evidence',
      checkedAt: '2026-01-03T00:00:00Z',
      expiresAt: '2099-01-01T00:00:00Z',
      checks: allChecks,
      roles,
    });
    if (spec.family !== undefined && spec.pool !== undefined) {
      models.push({ id: spec.id, family: spec.family, pool: spec.pool });
    }
  }

  const inputs: ProjectionInputs = {
    catalog: { items: [], selectedPlanIds: [], listings },
    inventory: { version: 1, groups: inventoryGroups },
    prices: { checkedAt: '2026-01-01T00:00:00Z', scope: 'synthetic roster rates', rows: priceRows },
    evidence: { version: 1, rows: evidenceRows },
    ...(includeAcp ? { acp: { version: 1, groups: acpGroups } } : {}),
  };

  return { inputs, families: { version: 1, models } };
}

function writeFixtures(dir: string, data: ReturnType<typeof makeInputs>) {
  const catalogPath = join(dir, 'catalog.json');
  const inventoryPath = join(dir, 'inventory.json');
  const pricesPath = join(dir, 'prices.json');
  const evidencePath = join(dir, 'evidence.json');
  const acpPath = join(dir, 'acp.json');
  const familiesPath = join(dir, 'families.json');
  writeFileSync(catalogPath, JSON.stringify(data.inputs.catalog));
  writeFileSync(inventoryPath, JSON.stringify(data.inputs.inventory));
  writeFileSync(pricesPath, JSON.stringify(data.inputs.prices));
  writeFileSync(evidencePath, JSON.stringify(data.inputs.evidence));
  if (data.inputs.acp !== undefined) {
    writeFileSync(acpPath, JSON.stringify(data.inputs.acp));
  }
  writeFileSync(familiesPath, JSON.stringify(data.families));
  return {
    catalogPath,
    inventoryPath,
    pricesPath,
    evidencePath,
    acpPath,
    familiesPath,
    flags: [
      '--catalog', catalogPath,
      '--inventory', inventoryPath,
      '--prices', pricesPath,
      '--evidence', evidencePath,
      ...(data.inputs.acp !== undefined ? ['--acp', acpPath] : []),
      '--families', familiesPath,
    ],
  };
}

function expectInputError(fn: () => unknown, label: string): void {
  assert.throws(fn, (err: unknown) => err instanceof InputError, label);
}

function expectRosterError(fn: () => unknown, code: string, label?: string): void {
  assert.throws(
    fn,
    (err: unknown) => err instanceof TeamRosterError && err.code === code,
    label ?? `expected TeamRosterError(${code})`,
  );
}

function assertRedacted(output: string, canaries: readonly string[], label: string): void {
  for (const canary of canaries) {
    assert.ok(!output.includes(canary), `${label} leaked canary: ${canary}`);
  }
}

test('parseFamilyMetadata enforces strict versioned schema and rejects duplicates and bad strings', () => {
  const valid = parseFamilyMetadata({
    version: 1,
    models: [
      { id: 'alpha/model-a', family: 'fam-a', pool: 'pool-1' },
      { id: 'beta/model-b', family: 'fam-b', pool: 'pool-2' },
    ],
  });
  assert.equal(valid.version, 1);
  assert.equal(valid.models.length, 2);

  const badCases: [string, unknown][] = [
    ['null root', null],
    ['array root', []],
    ['wrong version', { version: 2, models: [{ id: 'a/b', family: 'f', pool: 'p' }] }],
    ['string version', { version: '1', models: [{ id: 'a/b', family: 'f', pool: 'p' }] }],
    ['missing models', { version: 1 }],
    ['extra root key', { version: 1, models: [{ id: 'a/b', family: 'f', pool: 'p' }], extra: true }],
    ['empty models', { version: 1, models: [] }],
    ['non-object model', { version: 1, models: ['a/b'] }],
    ['missing pool', { version: 1, models: [{ id: 'a/b', family: 'f' }] }],
    ['extra model key', { version: 1, models: [{ id: 'a/b', family: 'f', pool: 'p', vendor: 'v' }] }],
    ['invalid id no slash', { version: 1, models: [{ id: 'model-a', family: 'f', pool: 'p' }] }],
    ['invalid id space', { version: 1, models: [{ id: 'a/b c', family: 'f', pool: 'p' }] }],
    ['empty family', { version: 1, models: [{ id: 'a/b', family: '', pool: 'p' }] }],
    ['whitespace family', { version: 1, models: [{ id: 'a/b', family: '   ', pool: 'p' }] }],
    ['leading space family', { version: 1, models: [{ id: 'a/b', family: ' fam', pool: 'p' }] }],
    ['trailing space pool', { version: 1, models: [{ id: 'a/b', family: 'f', pool: 'pool ' }] }],
    ['control char family', { version: 1, models: [{ id: 'a/b', family: 'f\n1', pool: 'p' }] }],
    ['control char pool', { version: 1, models: [{ id: 'a/b', family: 'f', pool: 'p\u0000' }] }],
    [
      'duplicate id',
      {
        version: 1,
        models: [
          { id: 'alpha/same', family: 'fam-a', pool: 'pool-1' },
          { id: 'alpha/same', family: 'fam-b', pool: 'pool-2' },
        ],
      },
    ],
  ];
  for (const [label, value] of badCases) {
    expectInputError(() => parseFamilyMetadata(value), label);
  }
});

test('planTeamRoster selects deterministic primary and specialist alternates and passes createTeam and previewTeamWorkspace', () => {
  const specs: ModelSpec[] = [
    { group: 'free-private', id: 'alpha/lead-1', version: 'vl1', effort: 'high', family: 'fam-alpha', pool: 'pool-a', roles: { lead: { passed: 10, total: 10 } } },
    { group: 'free-private', id: 'alpha/lead-2', version: 'vl2', effort: 'medium', family: 'fam-alpha', pool: 'pool-a', roles: { lead: { passed: 9, total: 10 } } },
    { group: 'free-private', id: 'alpha/lead-3', version: 'vl3', effort: 'default', family: 'fam-alpha', pool: 'pool-b', roles: { lead: { passed: 8, total: 10 } } },
    { group: 'free-private', id: 'beta/writer-1', version: 'vw1', effort: 'medium', family: 'fam-beta', pool: 'pool-c', roles: { coder: { passed: 10, total: 10 } } },
    { group: 'free-private', id: 'beta/writer-2', version: 'vw2', effort: 'low', family: 'fam-beta', pool: 'pool-c', roles: { coder: { passed: 9, total: 10 } } },
    { group: 'free-private', id: 'gamma/reviewer-1', version: 'vr1', effort: 'default', family: 'fam-gamma', pool: 'pool-d', roles: { reviewer: { passed: 10, total: 10 } } },
    { group: 'free-private', id: 'delta/reviewer-2', version: 'vr2', effort: 'medium', family: 'fam-delta', pool: 'pool-e', roles: { reviewer: { passed: 9, total: 10 } } },
  ];

  const dataA = makeInputs(specs);
  const dataB = makeInputs([...specs].reverse());
  dataB.families.models.reverse();

  const planA = planTeamRoster({ inputs: dataA.inputs, families: dataA.families, group: 'free-private' }, FIXED_NOW);
  const planB = planTeamRoster({ inputs: dataB.inputs, families: dataB.families, group: 'free-private' }, FIXED_NOW);

  assert.deepEqual(planA.document, planB.document);
  assert.deepEqual(planA.report, planB.report);
  assert.deepEqual(parseTeamRoster(planA.document), planA.roster);

  // Validates exact acceptance by createTeam
  createTeam({ inputs: dataA.inputs, roster: planA.roster }, { group: 'free-private', capacity: {}, now: () => FIXED_NOW });

  assert.equal(planA.report.workers, 7);
  assert.equal(planA.report.providers, 4);
  assert.equal(planA.report.families, 4);
  assert.equal(planA.report.pools, 5);
  assert.deepEqual(planA.report.agents, { team: 1, research: 2, writer: 2, reviewer: 2 });
  assert.deepEqual(planA.report.alternates, { research: 1, writer: 1, reviewer: 1 });
  assert.equal(planA.report.reviewerFamiliesDisjoint, true);
  assert.equal(planA.report.validated, true);
  assert.equal(planA.report.written, false);

  assert.deepEqual(
    planA.roster.map((w) => [w.agent, w.id, w.version, w.effort, w.family, w.pool]),
    [
      ['team', 'alpha/lead-1', 'vl1', 'high', 'fam-alpha', 'pool-a'],
      ['research', 'alpha/lead-2', 'vl2', 'medium', 'fam-alpha', 'pool-a'],
      ['research', 'alpha/lead-3', 'vl3', 'default', 'fam-alpha', 'pool-b'],
      ['writer', 'beta/writer-1', 'vw1', 'medium', 'fam-beta', 'pool-c'],
      ['writer', 'beta/writer-2', 'vw2', 'low', 'fam-beta', 'pool-c'],
      ['reviewer', 'gamma/reviewer-1', 'vr1', 'default', 'fam-gamma', 'pool-d'],
      ['reviewer', 'delta/reviewer-2', 'vr2', 'medium', 'fam-delta', 'pool-e'],
    ],
  );

  // Also passes previewTeamWorkspace with 0 blockers
  const ws = makeTempDir('codysseus-tr-ws-');
  try {
    const profiles = projectProfiles(dataA.inputs, {}, FIXED_NOW);
    const preview = previewTeamWorkspace({
      workspace: ws.path,
      desktop: 'free-private',
      client: 'opencode-desktop',
      port: 49152,
      profiles,
      inputs: dataA.inputs,
      roster: planA.roster,
      publicCleared: false,
    });
    assert.equal(preview.workers, 7);
    assert.equal(preview.providers, 4);
    assert.deepEqual(preview.blockers, []);
    assert.match(preview.digest, /^[0-9a-f]{64}$/);
  } finally {
    ws.cleanup();
  }
});

test('planTeamRoster supports minimal 4-model roster with 0 alternates', () => {
  const data = makeInputs([
    { group: 'included-private', id: 'a/l1', version: 'v1', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'included-private', id: 'a/l2', version: 'v2', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
    { group: 'included-private', id: 'b/w1', version: 'v3', effort: 'medium', family: 'f2', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
    { group: 'included-private', id: 'c/r1', version: 'v4', effort: 'default', family: 'f3', pool: 'p3', roles: { reviewer: { passed: 5, total: 5 } } },
  ]);
  const planned = planTeamRoster({ inputs: data.inputs, families: data.families, group: 'included-private' }, FIXED_NOW);
  assert.equal(planned.roster.length, 4);
  assert.deepEqual(planned.report.agents, { team: 1, research: 1, writer: 1, reviewer: 1 });
  assert.deepEqual(planned.report.alternates, { research: 0, writer: 0, reviewer: 0 });
});

test('planTeamRoster never guesses missing family metadata and fails closed with no-disjoint-reviewer', () => {
  // Missing family metadata for the only reviewer -> fails closed (never inferred from provider prefix)
  const missingReviewerMeta = makeInputs([
    { group: 'free-private', id: 'alpha/l1', version: 'v1', effort: 'default', family: 'fam-alpha', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'alpha/l2', version: 'v2', effort: 'default', family: 'fam-alpha', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
    { group: 'free-private', id: 'beta/w1', version: 'v3', effort: 'default', family: 'fam-beta', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'gamma/r1', version: 'v4', effort: 'default', roles: { reviewer: { passed: 5, total: 5 } } },
  ]);
  expectRosterError(
    () => planTeamRoster({ inputs: missingReviewerMeta.inputs, families: missingReviewerMeta.families, group: 'free-private' }, FIXED_NOW),
    'no-disjoint-reviewer',
  );

  // Overlapping family (exact match) -> no-disjoint-reviewer
  const overlap = makeInputs([
    { group: 'free-private', id: 'alpha/l1', version: 'v1', effort: 'default', family: 'fam-shared', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'alpha/l2', version: 'v2', effort: 'default', family: 'fam-other', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
    { group: 'free-private', id: 'beta/w1', version: 'v3', effort: 'default', family: 'fam-coder', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'gamma/r1', version: 'v4', effort: 'default', family: 'fam-shared', pool: 'p3', roles: { reviewer: { passed: 5, total: 5 } } },
  ]);
  expectRosterError(
    () => planTeamRoster({ inputs: overlap.inputs, families: overlap.families, group: 'free-private' }, FIXED_NOW),
    'no-disjoint-reviewer',
  );

  // Case-only difference in family name -> still overlapping -> no-disjoint-reviewer
  const caseOverlap = makeInputs([
    { group: 'free-private', id: 'alpha/l1', version: 'v1', effort: 'default', family: 'FamAlpha', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'alpha/l2', version: 'v2', effort: 'default', family: 'fam-beta', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
    { group: 'free-private', id: 'beta/w1', version: 'v3', effort: 'default', family: 'fam-gamma', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'gamma/r1', version: 'v4', effort: 'default', family: 'famalpha', pool: 'p3', roles: { reviewer: { passed: 5, total: 5 } } },
  ]);
  expectRosterError(
    () => planTeamRoster({ inputs: caseOverlap.inputs, families: caseOverlap.families, group: 'free-private' }, FIXED_NOW),
    'no-disjoint-reviewer',
  );

  // No reviewer qualifies at all -> no-disjoint-reviewer
  const noReviewer = makeInputs([
    { group: 'free-private', id: 'alpha/l1', version: 'v1', effort: 'default', family: 'fam-a', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'alpha/l2', version: 'v2', effort: 'default', family: 'fam-a', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
    { group: 'free-private', id: 'beta/w1', version: 'v3', effort: 'default', family: 'fam-b', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
  ]);
  expectRosterError(
    () => planTeamRoster({ inputs: noReviewer.inputs, families: noReviewer.families, group: 'free-private' }, FIXED_NOW),
    'no-disjoint-reviewer',
  );
});

test('planTeamRoster backtracks around overlapping writer and excludes colliding alternates', () => {
  const data = makeInputs([
    { group: 'free-private', id: 'a/l1', version: 'v1', effort: 'default', family: 'fam-a', pool: 'p1', roles: { lead: { passed: 10, total: 10 } } },
    { group: 'free-private', id: 'a/l2', version: 'v2', effort: 'default', family: 'fam-a', pool: 'p1', roles: { lead: { passed: 9, total: 10 } } },
    // Research alt shares reviewer family 'fam-r' -> must be skipped
    { group: 'free-private', id: 'r/l3', version: 'v3', effort: 'default', family: 'fam-r', pool: 'p4', roles: { lead: { passed: 8, total: 10 } } },
    // Top writer shares the only reviewer family 'fam-r' -> planner must backtrack to w2
    { group: 'free-private', id: 'r/w1', version: 'v4', effort: 'default', family: 'fam-r', pool: 'p4', roles: { coder: { passed: 10, total: 10 } } },
    { group: 'free-private', id: 'b/w2', version: 'v5', effort: 'default', family: 'fam-b', pool: 'p2', roles: { coder: { passed: 9, total: 10 } } },
    // Reviewer alt shares team/research family 'fam-a' -> cannot pair with r/w1 (forcing backtrack to b/w2) and must be skipped as alt
    { group: 'free-private', id: 'r/rev1', version: 'v6', effort: 'default', family: 'fam-r', pool: 'p4', roles: { reviewer: { passed: 10, total: 10 } } },
    { group: 'free-private', id: 'a/rev2', version: 'v7', effort: 'default', family: 'fam-a', pool: 'p1', roles: { reviewer: { passed: 9, total: 10 } } },
  ]);

  const planned = planTeamRoster({ inputs: data.inputs, families: data.families, group: 'free-private' }, FIXED_NOW);
  assert.deepEqual(
    planned.roster.map((w) => [w.agent, w.id, w.family]),
    [
      ['team', 'a/l1', 'fam-a'],
      ['research', 'a/l2', 'fam-a'],
      ['writer', 'b/w2', 'fam-b'],
      ['reviewer', 'r/rev1', 'fam-r'],
    ],
  );
  assert.deepEqual(planned.report.alternates, { research: 0, writer: 0, reviewer: 0 });
});

test('planTeamRoster enforces top-5 cap, profile blockers, public clearance, and role errors', () => {
  // 6th-ranked reviewer is disjoint, top 5 overlap -> must fail closed with no-disjoint-reviewer
  const topFiveOverlap: ModelSpec[] = [
    { group: 'free-private', id: 'a/l1', version: 'v1', effort: 'default', family: 'fam-shared', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'a/l2', version: 'v2', effort: 'default', family: 'fam-shared', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
    { group: 'free-private', id: 'b/w1', version: 'v3', effort: 'default', family: 'fam-shared', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'r/rev1', version: 'vr1', effort: 'default', family: 'fam-shared', pool: 'p3', roles: { reviewer: { passed: 10, total: 10 } } },
    { group: 'free-private', id: 'r/rev2', version: 'vr2', effort: 'default', family: 'fam-shared', pool: 'p3', roles: { reviewer: { passed: 9, total: 10 } } },
    { group: 'free-private', id: 'r/rev3', version: 'vr3', effort: 'default', family: 'fam-shared', pool: 'p3', roles: { reviewer: { passed: 8, total: 10 } } },
    { group: 'free-private', id: 'r/rev4', version: 'vr4', effort: 'default', family: 'fam-shared', pool: 'p3', roles: { reviewer: { passed: 7, total: 10 } } },
    { group: 'free-private', id: 'r/rev5', version: 'vr5', effort: 'default', family: 'fam-shared', pool: 'p3', roles: { reviewer: { passed: 6, total: 10 } } },
    { group: 'free-private', id: 'z/rev6', version: 'vr6', effort: 'default', family: 'fam-disjoint', pool: 'p4', roles: { reviewer: { passed: 5, total: 10 } } },
  ];
  const top5Data = makeInputs(topFiveOverlap);
  expectRosterError(
    () => planTeamRoster({ inputs: top5Data.inputs, families: top5Data.families, group: 'free-private' }, FIXED_NOW),
    'no-disjoint-reviewer',
  );

  // Missing ACP snapshot -> profile-blocked
  const noAcp = makeInputs([
    { group: 'free-private', id: 'a/l1', version: 'v1', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
  ], false);
  expectRosterError(
    () => planTeamRoster({ inputs: noAcp.inputs, families: noAcp.families, group: 'free-private' }, FIXED_NOW),
    'profile-blocked',
  );

  // Unsupported effort -> profile-blocked
  const badEffort = makeInputs([
    { group: 'free-private', id: 'a/l1', version: 'v1', effort: 'high', observedEfforts: ['low'], family: 'f1', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
  ]);
  expectRosterError(
    () => planTeamRoster({ inputs: badEffort.inputs, families: badEffort.families, group: 'free-private' }, FIXED_NOW),
    'profile-blocked',
  );

  // free-public without publicCleared -> profile-blocked; with publicCleared -> succeeds
  const pubData = makeInputs([
    { group: 'free-public', id: 'a/l1', version: 'v1', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'free-public', id: 'a/l2', version: 'v2', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
    { group: 'free-public', id: 'b/w1', version: 'v3', effort: 'default', family: 'f2', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
    { group: 'free-public', id: 'c/r1', version: 'v4', effort: 'default', family: 'f3', pool: 'p3', roles: { reviewer: { passed: 5, total: 5 } } },
  ]);
  expectRosterError(
    () => planTeamRoster({ inputs: pubData.inputs, families: pubData.families, group: 'free-public' }, FIXED_NOW),
    'profile-blocked',
  );
  const pubPlanned = planTeamRoster(
    { inputs: pubData.inputs, families: pubData.families, group: 'free-public', publicCleared: true },
    FIXED_NOW,
  );
  assert.equal(pubPlanned.roster.length, 4);

  // Role-specific errors
  const noTeam = makeInputs([
    { group: 'free-private', id: 'b/w1', version: 'v3', effort: 'default', family: 'f2', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
  ]);
  expectRosterError(
    () => planTeamRoster({ inputs: noTeam.inputs, families: noTeam.families, group: 'free-private' }, FIXED_NOW),
    'no-qualified-team',
  );

  const noResearch = makeInputs([
    { group: 'free-private', id: 'a/l1', version: 'v1', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'b/w1', version: 'v3', effort: 'default', family: 'f2', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
  ]);
  expectRosterError(
    () => planTeamRoster({ inputs: noResearch.inputs, families: noResearch.families, group: 'free-private' }, FIXED_NOW),
    'no-qualified-research',
  );

  const noWriter = makeInputs([
    { group: 'free-private', id: 'a/l1', version: 'v1', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'a/l2', version: 'v2', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
    { group: 'free-private', id: 'c/r1', version: 'v4', effort: 'default', family: 'f3', pool: 'p3', roles: { reviewer: { passed: 5, total: 5 } } },
  ]);
  expectRosterError(
    () => planTeamRoster({ inputs: noWriter.inputs, families: noWriter.families, group: 'free-private' }, FIXED_NOW),
    'no-qualified-writer',
  );
});

test('validateTeamRosterOutputPath and writeTeamRosterAtomic0600 enforce hardened 0600 writes', () => {
  const dir = makeTempDir('codysseus-tr-write-');
  const data = makeInputs([
    { group: 'free-private', id: 'a/l1', version: 'v1', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'a/l2', version: 'v2', effort: 'default', family: 'f1', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
    { group: 'free-private', id: 'b/w1', version: 'v3', effort: 'default', family: 'f2', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
    { group: 'free-private', id: 'c/r1', version: 'v4', effort: 'default', family: 'f3', pool: 'p3', roles: { reviewer: { passed: 5, total: 5 } } },
  ]);
  const planned = planTeamRoster({ inputs: data.inputs, families: data.families, group: 'free-private' }, FIXED_NOW);

  try {
    const outPath = join(dir.path, 'roster.json');
    writeTeamRosterAtomic0600(outPath, planned.document);
    assert.ok(existsSync(outPath));
    if (process.platform !== 'win32') {
      assert.equal(statSync(outPath).mode & 0o777, 0o600);
    }
    assert.deepEqual(JSON.parse(readFileSync(outPath, 'utf8')), planned.document);
    assert.deepEqual(readdirSync(dir.path).filter((f) => f.includes('.tmp')), []);

    // Atomic overwrite succeeds on existing owned file
    writeTeamRosterAtomic0600(outPath, planned.document);
    assert.deepEqual(JSON.parse(readFileSync(outPath, 'utf8')), planned.document);

    // Invalid paths
    expectRosterError(() => validateTeamRosterOutputPath(''), 'invalid-out');
    expectRosterError(() => validateTeamRosterOutputPath(`${dir.path}/`), 'invalid-out');
    expectRosterError(() => validateTeamRosterOutputPath(join(dir.path, 'bad\u0000name.json')), 'invalid-out');
    const targetDir = join(dir.path, 'target-dir');
    mkdirSync(targetDir, { mode: 0o700 });
    expectRosterError(() => validateTeamRosterOutputPath(targetDir), 'invalid-out');

    // Home and root directories rejected
    expectRosterError(() => validateTeamRosterOutputPath(join(homedir(), 'roster.json')), 'insecure-parent');
    expectRosterError(() => validateTeamRosterOutputPath('/roster.json'), 'insecure-parent');

    // Global AI settings path rejected
    const prevXdg = process.env.XDG_CONFIG_HOME;
    const xdgDir = join(dir.path, 'xdg');
    const xdgOpenCode = join(xdgDir, 'opencode');
    mkdirSync(xdgOpenCode, { recursive: true, mode: 0o700 });
    process.env.XDG_CONFIG_HOME = xdgDir;
    try {
      expectRosterError(() => validateTeamRosterOutputPath(join(xdgOpenCode, 'roster.json')), 'unsafe-out');
    } finally {
      if (prevXdg === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = prevXdg;
    }

    if (process.platform !== 'win32') {
      // Loose parent directory (0755)
      const looseDir = join(dir.path, 'loose');
      mkdirSync(looseDir, { mode: 0o700 });
      chmodSync(looseDir, 0o755);
      expectRosterError(() => validateTeamRosterOutputPath(join(looseDir, 'roster.json')), 'insecure-parent');

      // Symlink target
      const realFile = join(dir.path, 'real.json');
      writeFileSync(realFile, '{}');
      const symTarget = join(dir.path, 'sym.json');
      symlinkSync(realFile, symTarget);
      expectRosterError(() => validateTeamRosterOutputPath(symTarget), 'symlink-forbidden');

      // Symlink parent
      const realSub = join(dir.path, 'real-sub');
      mkdirSync(realSub, { mode: 0o700 });
      const symSub = join(dir.path, 'sym-sub');
      symlinkSync(realSub, symSub);
      expectRosterError(() => validateTeamRosterOutputPath(join(symSub, 'roster.json')), 'symlink-forbidden');

      // Symlink ancestor
      const deepSub = join(realSub, 'nested');
      mkdirSync(deepSub, { mode: 0o700 });
      expectRosterError(() => validateTeamRosterOutputPath(join(symSub, 'nested', 'roster.json')), 'symlink-forbidden');

      // Hardlink target (nlink > 1)
      const hardA = join(dir.path, 'hard-a.json');
      const hardB = join(dir.path, 'hard-b.json');
      writeFileSync(hardA, '{}');
      linkSync(hardA, hardB);
      expectRosterError(() => validateTeamRosterOutputPath(hardA), 'invalid-out');
    }

    // Failed planning never creates --out
    const overlap = makeInputs([
      { group: 'free-private', id: 'a/l1', version: 'v1', effort: 'default', family: 'same', pool: 'p1', roles: { lead: { passed: 5, total: 5 } } },
      { group: 'free-private', id: 'a/l2', version: 'v2', effort: 'default', family: 'same', pool: 'p1', roles: { lead: { passed: 4, total: 5 } } },
      { group: 'free-private', id: 'b/w1', version: 'v3', effort: 'default', family: 'same', pool: 'p2', roles: { coder: { passed: 5, total: 5 } } },
      { group: 'free-private', id: 'c/r1', version: 'v4', effort: 'default', family: 'same', pool: 'p3', roles: { reviewer: { passed: 5, total: 5 } } },
    ]);
    const neverOut = join(dir.path, 'never-created.json');
    expectRosterError(
      () => runTeamRoster({ inputs: overlap.inputs, families: overlap.families, group: 'free-private', out: neverOut }, FIXED_NOW),
      'no-disjoint-reviewer',
    );
    assert.equal(existsSync(neverOut), false);
  } finally {
    dir.cleanup();
  }
});

test('CLI team roster handles help, atomic 0600 output, setup preview integration, and strict redaction', () => {
  const dir = makeTempDir('codysseus-tr-cli-');
  const ws = makeTempDir('codysseus-tr-cli-ws-');
  try {
    // --help and team --help
    const help = spawnSync(process.execPath, [binPath, 'team', 'roster', '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /Codysseus deterministic Team roster planner/);

    const teamHelp = spawnSync(process.execPath, [binPath, 'team', '--help'], { encoding: 'utf8' });
    assert.equal(teamHelp.status, 0, teamHelp.stderr);
    assert.match(teamHelp.stdout, /Codysseus real-input Team run driver/);
    assert.match(teamHelp.stdout, /team roster --help/);

    const badHelp = spawnSync(process.execPath, [binPath, 'team', 'roster', '--help', '--json'], { encoding: 'utf8' });
    assert.equal(badHelp.status, 2);
    assert.equal(badHelp.stdout, '');

    const canaries = [
      'canary-prov-a',
      'canary-prov-b',
      'canary-prov-c',
      'canary-lead-1',
      'canary-lead-2',
      'canary-writer-1',
      'canary-reviewer-1',
      'canary-ver-91',
      'canary-ver-92',
      'canary-ver-93',
      'canary-ver-94',
      'CANARY_FAM_ALPHA',
      'CANARY_FAM_BETA',
      'CANARY_FAM_GAMMA',
      'CANARY_POOL_1',
      'CANARY_POOL_2',
      'CANARY_POOL_3',
      'canary-roster-file-99',
    ];

    const data = makeInputs([
      { group: 'free-private', id: 'canary-prov-a/canary-lead-1', version: 'canary-ver-91', effort: 'default', family: 'CANARY_FAM_ALPHA', pool: 'CANARY_POOL_1', roles: { lead: { passed: 5, total: 5 } } },
      { group: 'free-private', id: 'canary-prov-a/canary-lead-2', version: 'canary-ver-92', effort: 'medium', family: 'CANARY_FAM_ALPHA', pool: 'CANARY_POOL_1', roles: { lead: { passed: 4, total: 5 } } },
      { group: 'free-private', id: 'canary-prov-b/canary-writer-1', version: 'canary-ver-93', effort: 'medium', family: 'CANARY_FAM_BETA', pool: 'CANARY_POOL_2', roles: { coder: { passed: 5, total: 5 } } },
      { group: 'free-private', id: 'canary-prov-c/canary-reviewer-1', version: 'canary-ver-94', effort: 'default', family: 'CANARY_FAM_GAMMA', pool: 'CANARY_POOL_3', roles: { reviewer: { passed: 5, total: 5 } } },
    ]);
    const fixtures = writeFixtures(dir.path, data);
    const outPath = join(dir.path, 'canary-roster-file-99.json');

    // JSON output + --out 0600
    const jsonRun = spawnSync(
      process.execPath,
      [binPath, 'team', 'roster', '--desktop', 'free-private', ...fixtures.flags, '--out', outPath, '--json'],
      { encoding: 'utf8' },
    );
    assert.equal(jsonRun.status, 0, jsonRun.stderr);
    assertRedacted(jsonRun.stdout, [...canaries, dir.path, outPath], 'json stdout');
    assertRedacted(jsonRun.stderr, [...canaries, dir.path, outPath], 'json stderr');
    const report = JSON.parse(jsonRun.stdout) as Record<string, unknown>;
    assert.equal(report.mode, 'aggregate');
    assert.equal(report.group, 'free-private');
    assert.equal(report.workers, 4);
    assert.equal(report.providers, 3);
    assert.equal(report.families, 3);
    assert.equal(report.pools, 3);
    assert.equal(report.reviewerFamiliesDisjoint, true);
    assert.equal(report.validated, true);
    assert.equal(report.written, true);
    if (process.platform !== 'win32') {
      assert.equal(statSync(outPath).mode & 0o777, 0o600);
    }

    // Text output redaction check
    const textRun = spawnSync(
      process.execPath,
      [binPath, 'team', 'roster', '--desktop', 'free-private', ...fixtures.flags],
      { encoding: 'utf8' },
    );
    assert.equal(textRun.status, 0, textRun.stderr);
    assertRedacted(textRun.stdout, [...canaries, dir.path, outPath], 'text stdout');
    assertRedacted(textRun.stderr, [...canaries, dir.path, outPath], 'text stderr');
    assert.match(textRun.stdout, /Codysseus Team roster summary/);
    assert.match(textRun.stdout, /reviewerFamiliesDisjoint/);

    // Generated roster.json feeds directly into setup preview --team with 0 blockers
    const setupRes = spawnSync(
      process.execPath,
      [
        binPath,
        'setup',
        'preview',
        '--desktop', 'free-private',
        '--workspace', ws.path,
        '--team',
        '--roster', outPath,
        '--port', '49152',
        '--catalog', fixtures.catalogPath,
        '--inventory', fixtures.inventoryPath,
        '--prices', fixtures.pricesPath,
        '--evidence', fixtures.evidencePath,
        '--acp', fixtures.acpPath,
        '--json',
      ],
      { encoding: 'utf8' },
    );
    assert.equal(setupRes.status, 0, setupRes.stderr);
    const setupPreview = JSON.parse(setupRes.stdout) as { workers: number; providers: number; blockers: string[]; digest: string };
    assert.equal(setupPreview.workers, 4);
    assert.equal(setupPreview.providers, 3);
    assert.deepEqual(setupPreview.blockers, []);
    assert.match(setupPreview.digest, /^[0-9a-f]{64}$/);

    // Failure path: no-disjoint-reviewer stays redacted and does not write --out
    const overlapDir = join(dir.path, 'overlap');
    mkdirSync(overlapDir, { mode: 0o700 });
    const overlapData = makeInputs([
      { group: 'free-private', id: 'canary-prov-a/canary-lead-1', version: 'canary-ver-91', effort: 'default', family: 'CANARY_FAM_ALPHA', pool: 'CANARY_POOL_1', roles: { lead: { passed: 5, total: 5 } } },
      { group: 'free-private', id: 'canary-prov-a/canary-lead-2', version: 'canary-ver-92', effort: 'default', family: 'CANARY_FAM_ALPHA', pool: 'CANARY_POOL_1', roles: { lead: { passed: 4, total: 5 } } },
      { group: 'free-private', id: 'canary-prov-b/canary-writer-1', version: 'canary-ver-93', effort: 'default', family: 'CANARY_FAM_BETA', pool: 'CANARY_POOL_2', roles: { coder: { passed: 5, total: 5 } } },
      { group: 'free-private', id: 'canary-prov-c/canary-reviewer-1', version: 'canary-ver-94', effort: 'default', family: 'CANARY_FAM_ALPHA', pool: 'CANARY_POOL_3', roles: { reviewer: { passed: 5, total: 5 } } },
    ]);
    const overlapFixtures = writeFixtures(overlapDir, overlapData);
    const failOut = join(overlapDir, 'should-not-exist.json');
    const failRun = spawnSync(
      process.execPath,
      [binPath, 'team', 'roster', '--desktop', 'free-private', ...overlapFixtures.flags, '--out', failOut],
      { encoding: 'utf8' },
    );
    assert.equal(failRun.status, 1);
    assert.equal(failRun.stdout, '');
    assert.equal(failRun.stderr.trim(), 'error: team-roster no-disjoint-reviewer');
    assertRedacted(failRun.stderr, [...canaries, overlapDir, failOut], 'overlap stderr');
    assert.equal(existsSync(failOut), false);

    // Malformed JSON and missing file stay redacted
    const badJsonPath = join(dir.path, 'bad-families.json');
    writeFileSync(badJsonPath, `{ "CANARY_FAM_ALPHA" `);
    const badJsonRun = spawnSync(
      process.execPath,
      [
        binPath, 'team', 'roster',
        '--desktop', 'free-private',
        '--catalog', fixtures.catalogPath,
        '--inventory', fixtures.inventoryPath,
        '--prices', fixtures.pricesPath,
        '--families', badJsonPath,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(badJsonRun.status, 1);
    assertRedacted(badJsonRun.stderr, [...canaries, dir.path], 'bad json stderr');

    const missingRun = spawnSync(
      process.execPath,
      [
        binPath, 'team', 'roster',
        '--desktop', 'free-private',
        '--catalog', fixtures.catalogPath,
        '--inventory', fixtures.inventoryPath,
        '--prices', fixtures.pricesPath,
        '--families', join(dir.path, 'missing-canary-file.json'),
      ],
      { encoding: 'utf8' },
    );
    assert.equal(missingRun.status, 1);
    assertRedacted(missingRun.stderr, [...canaries, dir.path, 'missing-canary-file'], 'missing stderr');

    if (process.platform !== 'win32') {
      const looseDir = join(dir.path, 'loose');
      mkdirSync(looseDir, { mode: 0o700 });
      chmodSync(looseDir, 0o755);
      const looseRun = spawnSync(
        process.execPath,
        [binPath, 'team', 'roster', '--desktop', 'free-private', ...fixtures.flags, '--out', join(looseDir, 'r.json')],
        { encoding: 'utf8' },
      );
      assert.equal(looseRun.status, 1);
      assert.equal(looseRun.stderr.trim(), 'error: team-roster insecure-parent');
      assertRedacted(looseRun.stderr, [...canaries, dir.path], 'loose stderr');
    }

    // Invalid flag combinations exit 2 with empty stdout
    const badCombos: string[][] = [
      ['team', 'roster'],
      ['team', 'roster', '--desktop', 'free-private'],
      ['team', 'roster', '--desktop', 'invalid', ...fixtures.flags],
      ['team', 'roster', '--unknown-flag'],
      ['team', 'roster', '--desktop', 'free-private', '--catalog', fixtures.catalogPath, '--inventory', fixtures.inventoryPath, '--prices', fixtures.pricesPath],
      ['team', 'roster', '--desktop', 'free-private', ...fixtures.flags, '--desktop', 'free-private'],
    ];
    for (const combo of badCombos) {
      const res = spawnSync(process.execPath, [binPath, ...combo], { encoding: 'utf8' });
      assert.equal(res.status, 2, `expected exit 2 for: ${combo.join(' ')}`);
      assert.equal(res.stdout, '', `expected empty stdout for: ${combo.join(' ')}`);
    }
  } finally {
    ws.cleanup();
    dir.cleanup();
  }
});
