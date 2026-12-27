export { assembleCatalog, assembleCatalogDetailed } from './catalog.ts';
export type { CatalogInputs, CatalogSection, DetailedCatalog } from './catalog.ts';

export {
  InputError,
  INVENTORY_GROUPS,
  PERKS_PIN,
  PERKULES_CONTRACT_PIN,
  PYLON_PIN,
} from '../adapters/public.ts';

export { parseRanking } from '../adapters/ranking.ts';

export { rank } from './rank.ts';
export type {
  Confidence,
  PickRow,
  RankOutput,
  RankRow,
  RankSummary,
  RoleAssessment,
} from './rank.ts';

export { projectProfiles } from './setup.ts';
export type {
  Choice,
  Profile,
  ProjectionInputs,
  ProjectionOptions,
} from './setup.ts';

export {
  applyAcpProfiles,
  applyTeamWorkspace,
  applyWorkspace,
  PLUGIN_DIGEST,
  previewAcpProfiles,
  previewTeamWorkspace,
  previewWorkspace,
  rollbackAcpProfiles,
  rollbackTeamWorkspace,
  rollbackWorkspace,
  SandboxError,
  VERIFIED_VERSIONS,
  verifyPluginDigest,
} from './sandbox.ts';
export type {
  AcpProfileGroupSummary,
  AcpProfilesInput,
  AcpProfilesPreview,
  PluginDigestCheck,
  SandboxApplyResult,
  SandboxRollbackResult,
  TeamClient,
  TeamWorkspaceInput,
  TeamWorkspacePreview,
  WorkspaceChange,
  WorkspaceInput,
  WorkspacePreview,
} from './sandbox.ts';

export {
  createTeam,
  createTeamGate,
  parseTeamRoster,
  parseWorker,
} from './team.ts';
export type {
  Agent,
  Intent,
  RunOutcome,
  TeamData,
  TeamGate,
  TeamGateSlot,
  TeamGateStats,
  TeamIO,
  TurnResult,
  Worker,
} from './team.ts';

export { runTeamDriver, TeamRunError } from './team-run.ts';
export type { TeamRunDeps, TeamRunInput, TeamRunResult } from './team-run.ts';

export {
  parseFamilyMetadata,
  planTeamRoster,
  runTeamRoster,
  TeamRosterError,
  validateTeamRosterOutputPath,
  writeTeamRosterAtomic0600,
} from './team-roster.ts';
export type {
  FamilyMetadata,
  ModelFamilyEntry,
  PlanTeamRosterInput,
  PlanTeamRosterResult,
  RunTeamRosterInput,
  TeamRosterDocument,
  TeamRosterReport,
} from './team-roster.ts';

export { DEFAULT_WARN_DAYS, MAX_WARN_DAYS, runDoctor } from './doctor.ts';
export type {
  DoctorCheck,
  DoctorCheckId,
  DoctorDeps,
  DoctorInput,
  DoctorReport,
  DoctorStatus,
} from './doctor.ts';

export {
  buildDemoObservedModels,
  buildObservedSnapshot,
  buildObservedSnapshotDetailed,
  DEFAULT_OBSERVE_TIMEOUT_MS,
  dumpOpenCodeModelsFromCli,
  MAX_OBSERVE_TIMEOUT_MS,
  MIN_OBSERVE_TIMEOUT_MS,
  ObserveError,
  runObserve,
  validateObserveOutputPath,
  writeObservedSnapshotAtomic0600,
} from './observe.ts';
export type {
  BuildObservedResult,
  ObserveDeps,
  ObserveGroupAggregate,
  ObserveInput,
  ObserveReport,
  ObserveRunResult,
  ObserveSource,
} from './observe.ts';

export {
  evaluateTrialTask,
  TASKS_PER_ROLE,
  TRIAL_SUITE,
  TRIAL_SUITE_SOURCE,
  TRIAL_SUITE_VERSION,
} from './trials/suite.ts';
export type { EvaluateOptions, TrialTask, TrialTaskVerdict } from './trials/suite.ts';

export {
  DEFAULT_TRIAL_TIMEOUT_MS,
  MAX_TRIAL_TIMEOUT_MS,
  MIN_TRIAL_TIMEOUT_MS,
  runRoleTrials,
  TrialRunError,
} from './trials/runner.ts';
export type {
  TrialEvidenceDocument,
  TrialEvidenceRow,
  TrialRoleAggregate,
  TrialRunDeps,
  TrialRunInput,
  TrialRunReport,
  TrialRunResult,
} from './trials/runner.ts';

export { TransactionError } from './transaction.ts';

export { CHECKS, ROLES } from './types.ts';
export type {
  Catalog,
  Check,
  Evidence,
  Filters,
  Group,
  Identity,
  Item,
  Listing,
  Price,
  Result,
  Role,
  Status,
} from './types.ts';
