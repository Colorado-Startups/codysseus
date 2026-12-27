import {
  cleanRequiredString,
  expectArray,
  expectRecord,
  INVENTORY_GROUPS,
  InputError,
  validInventoryId,
} from '../adapters/public.ts';
import { parseRanking } from '../adapters/ranking.ts';
import { validateManagedOutputPath, writeJsonAtomic0600 } from './observe.ts';
import { rank } from './rank.ts';
import { projectProfiles, type ProjectionInputs } from './setup.ts';
import { createTeam, parseTeamRoster, type Agent, type Worker } from './team.ts';
import type { Group, Role } from './types.ts';

const ROOT_KEYS = 'models,version';
const MODEL_KEYS = 'family,id,pool';

export class TeamRosterError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(`team-roster ${code}`);
    this.name = 'TeamRosterError';
    this.code = code;
  }
}

export type ModelFamilyEntry = {
  id: string;
  family: string;
  pool: string;
};

export type FamilyMetadata = {
  version: 1;
  models: ModelFamilyEntry[];
};

export type TeamRosterDocument = {
  version: 1;
  workers: Worker[];
};

export type TeamRosterReport = {
  mode: 'aggregate';
  group: Group;
  workers: number;
  providers: number;
  families: number;
  pools: number;
  agents: Record<Agent, number>;
  alternates: { research: number; writer: number; reviewer: number };
  reviewerFamiliesDisjoint: true;
  validated: true;
  written: boolean;
};

export type PlanTeamRosterInput = {
  inputs: ProjectionInputs;
  families: unknown;
  group: Group;
  publicCleared?: boolean;
};

export type RunTeamRosterInput = PlanTeamRosterInput & {
  out?: string;
};

export type PlanTeamRosterResult = {
  document: TeamRosterDocument;
  roster: Worker[];
  report: TeamRosterReport;
};

type Candidate = {
  id: string;
  rank: number;
  version: string;
  effort: string;
  family: string;
  familyKey: string;
  pool: string;
};

function failInput(): never {
  throw new InputError();
}

function failRoster(code: string): never {
  throw new TeamRosterError(code);
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function cleanTrimmedString(record: Record<string, unknown>, key: string): string {
  const value = cleanRequiredString(record, key);
  if (value !== value.trim()) failInput();
  return value;
}

export function parseFamilyMetadata(raw: unknown): FamilyMetadata {
  const root = expectRecord(raw);
  if (Object.keys(root).sort().join(',') !== ROOT_KEYS) failInput();
  if (root.version !== 1) failInput();
  const rawModels = expectArray(root.models);
  if (rawModels.length === 0) failInput();

  const seenIds = new Set<string>();
  const models: ModelFamilyEntry[] = rawModels.map((entry) => {
    const row = expectRecord(entry);
    if (Object.keys(row).sort().join(',') !== MODEL_KEYS) failInput();
    const { id } = row;
    if (typeof id !== 'string' || !validInventoryId(id)) failInput();
    if (seenIds.has(id)) failInput();
    seenIds.add(id);
    return {
      id,
      family: cleanTrimmedString(row, 'family'),
      pool: cleanTrimmedString(row, 'pool'),
    };
  });

  return { version: 1, models };
}

function buildWorker(agent: Agent, group: Group, candidate: Candidate): Worker {
  return {
    agent,
    group,
    id: candidate.id,
    version: candidate.version,
    effort: candidate.effort,
    family: candidate.family,
    pool: candidate.pool,
  };
}

function hasDistinctTriple(
  leadCandidates: readonly Candidate[],
  coderCandidates: readonly Candidate[],
): boolean {
  for (const team of leadCandidates) {
    for (const research of leadCandidates) {
      if (research.id === team.id) continue;
      for (const writer of coderCandidates) {
        if (writer.id !== team.id && writer.id !== research.id) return true;
      }
    }
  }
  return false;
}

export function planTeamRoster(
  input: PlanTeamRosterInput,
  now = Date.now(),
): PlanTeamRosterResult {
  if (!INVENTORY_GROUPS.includes(input.group)) failInput();
  const metadata = parseFamilyMetadata(input.families);
  const metaById = new Map<string, ModelFamilyEntry>(
    metadata.models.map((entry) => [entry.id, entry]),
  );

  const profiles = projectProfiles(
    input.inputs,
    { publicCleared: input.publicCleared },
    now,
  );
  const ranked = rank(
    parseRanking(input.inputs.catalog, input.inputs.prices, input.inputs.evidence),
    { publicCleared: input.publicCleared },
    now,
  );

  const profile = profiles.find((entry) => entry.group === input.group);
  if (profile === undefined || profile.blockers.length > 0) {
    failRoster('profile-blocked');
  }

  const choiceById = new Map(
    profile.choices.map((choice) => [
      choice.id,
      { version: choice.version, effort: choice.effort },
    ]),
  );

  function candidatesForRole(role: Role): Candidate[] {
    const picks = ranked.picks
      .filter((pick) => pick.group === input.group && pick.role === role)
      .sort((left, right) => left.rank - right.rank || compareText(left.id, right.id));
    const candidates: Candidate[] = [];
    for (const pick of picks) {
      const choice = choiceById.get(pick.id);
      const meta = metaById.get(pick.id);
      if (choice === undefined || meta === undefined) continue;
      candidates.push({
        id: pick.id,
        rank: pick.rank,
        version: choice.version,
        effort: choice.effort,
        family: meta.family,
        familyKey: meta.family.toLowerCase(),
        pool: meta.pool,
      });
    }
    return candidates;
  }

  const leadCandidates = candidatesForRole('lead');
  const coderCandidates = candidatesForRole('coder');
  const reviewerCandidates = candidatesForRole('reviewer');

  if (leadCandidates.length === 0) failRoster('no-qualified-team');
  if (leadCandidates.length < 2) failRoster('no-qualified-research');
  if (!hasDistinctTriple(leadCandidates, coderCandidates)) {
    failRoster('no-qualified-writer');
  }

  let primary: {
    team: Candidate;
    research: Candidate;
    writer: Candidate;
    reviewer: Candidate;
  } | null = null;

  outer: for (const team of leadCandidates) {
    for (const research of leadCandidates) {
      if (research.id === team.id) continue;
      for (const writer of coderCandidates) {
        if (writer.id === team.id || writer.id === research.id) continue;
        const nonReviewerFamilies = new Set([
          team.familyKey,
          research.familyKey,
          writer.familyKey,
        ]);
        for (const reviewer of reviewerCandidates) {
          if (
            reviewer.id === team.id ||
            reviewer.id === research.id ||
            reviewer.id === writer.id
          ) {
            continue;
          }
          if (nonReviewerFamilies.has(reviewer.familyKey)) continue;
          primary = { team, research, writer, reviewer };
          break outer;
        }
      }
    }
  }

  if (primary === null) failRoster('no-disjoint-reviewer');

  const usedIds = new Set<string>([
    primary.team.id,
    primary.research.id,
    primary.writer.id,
    primary.reviewer.id,
  ]);
  const nonReviewerFamilies = new Set<string>([
    primary.team.familyKey,
    primary.research.familyKey,
    primary.writer.familyKey,
  ]);
  const reviewerFamilies = new Set<string>([primary.reviewer.familyKey]);

  const researchAlt = leadCandidates.find(
    (candidate) =>
      !usedIds.has(candidate.id) && !reviewerFamilies.has(candidate.familyKey),
  );
  if (researchAlt !== undefined) {
    usedIds.add(researchAlt.id);
    nonReviewerFamilies.add(researchAlt.familyKey);
  }

  const writerAlt = coderCandidates.find(
    (candidate) =>
      !usedIds.has(candidate.id) && !reviewerFamilies.has(candidate.familyKey),
  );
  if (writerAlt !== undefined) {
    usedIds.add(writerAlt.id);
    nonReviewerFamilies.add(writerAlt.familyKey);
  }

  const reviewerAlt = reviewerCandidates.find(
    (candidate) =>
      !usedIds.has(candidate.id) && !nonReviewerFamilies.has(candidate.familyKey),
  );
  if (reviewerAlt !== undefined) {
    usedIds.add(reviewerAlt.id);
    reviewerFamilies.add(reviewerAlt.familyKey);
  }

  const workers: Worker[] = [
    buildWorker('team', input.group, primary.team),
    buildWorker('research', input.group, primary.research),
  ];
  if (researchAlt !== undefined) {
    workers.push(buildWorker('research', input.group, researchAlt));
  }
  workers.push(buildWorker('writer', input.group, primary.writer));
  if (writerAlt !== undefined) {
    workers.push(buildWorker('writer', input.group, writerAlt));
  }
  workers.push(buildWorker('reviewer', input.group, primary.reviewer));
  if (reviewerAlt !== undefined) {
    workers.push(buildWorker('reviewer', input.group, reviewerAlt));
  }

  const document: TeamRosterDocument = { version: 1, workers };
  let validated: Worker[];
  try {
    validated = parseTeamRoster(document);
    createTeam(
      { inputs: input.inputs, roster: validated },
      {
        group: input.group,
        publicCleared: input.publicCleared,
        capacity: {},
        now: () => now,
      },
    );
  } catch {
    failRoster('validation-failed');
  }

  const providerSet = new Set<string>();
  const familySet = new Set<string>();
  const poolSet = new Set<string>();
  const agents: Record<Agent, number> = {
    team: 0,
    research: 0,
    writer: 0,
    reviewer: 0,
  };
  for (const worker of validated) {
    const slash = worker.id.indexOf('/');
    if (slash > 0) providerSet.add(worker.id.slice(0, slash));
    familySet.add(worker.family.toLowerCase());
    poolSet.add(worker.pool);
    agents[worker.agent] += 1;
  }

  const report: TeamRosterReport = {
    mode: 'aggregate',
    group: input.group,
    workers: validated.length,
    providers: providerSet.size,
    families: familySet.size,
    pools: poolSet.size,
    agents,
    alternates: {
      research: researchAlt === undefined ? 0 : 1,
      writer: writerAlt === undefined ? 0 : 1,
      reviewer: reviewerAlt === undefined ? 0 : 1,
    },
    reviewerFamiliesDisjoint: true,
    validated: true,
    written: false,
  };

  return {
    document: { version: 1, workers: validated },
    roster: validated,
    report,
  };
}

export function validateTeamRosterOutputPath(
  outPath: string,
): { parent: string; target: string } {
  return validateManagedOutputPath(outPath, failRoster);
}

export function writeTeamRosterAtomic0600(
  outPath: string,
  document: TeamRosterDocument,
): void {
  const validated = parseTeamRoster(document);
  writeJsonAtomic0600(outPath, { version: 1, workers: validated }, 'roster', failRoster);
}

export function runTeamRoster(
  input: RunTeamRosterInput,
  now = Date.now(),
): PlanTeamRosterResult {
  if (input.out !== undefined) {
    validateTeamRosterOutputPath(input.out);
  }
  const planned = planTeamRoster(input, now);
  if (input.out !== undefined) {
    writeTeamRosterAtomic0600(input.out, planned.document);
    return {
      ...planned,
      report: { ...planned.report, written: true },
    };
  }
  return planned;
}
