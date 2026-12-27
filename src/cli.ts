import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { INVENTORY_GROUPS, InputError, PERKS_PIN, PYLON_PIN } from '../adapters/public.ts';
import { parseRanking } from '../adapters/ranking.ts';
import { assembleCatalogDetailed, type CatalogSection } from './catalog.ts';
import {
  DEFAULT_WARN_DAYS,
  MAX_WARN_DAYS,
  runDoctor,
  type DoctorCheck,
  type DoctorReport,
} from './doctor.ts';
import {
  buildDemoObservedModels,
  ObserveError,
  runObserve,
  type ObserveReport,
} from './observe.ts';
import { rank, type RankOutput } from './rank.ts';
import { projectProfiles, type Profile } from './setup.ts';
import {
  applyAcpProfiles,
  applySandbox,
  applyTeamWorkspace,
  applyWorkspace,
  previewAcpProfiles,
  previewSandbox,
  previewTeamWorkspace,
  previewWorkspace,
  rollbackAcpProfiles,
  rollbackSandbox,
  rollbackTeamWorkspace,
  rollbackWorkspace,
  SandboxError,
  validateAcpDirScope,
  validateAcpWorkspacesScope,
  validateWorkspaceScope,
  type AcpProfilesPreview,
  type SandboxApplyResult,
  type SandboxRollbackResult,
  type TeamClient,
  type TeamWorkspacePreview,
  type WorkspacePreview,
} from './sandbox.ts';
import { parseTeamRoster, type Intent } from './team.ts';
import {
  runTeamRoster,
  TeamRosterError,
  type TeamRosterReport,
} from './team-roster.ts';
import { runTeamDriver, TeamRunError, type TeamRunResult } from './team-run.ts';
import {
  DEFAULT_TRIAL_TIMEOUT_MS,
  MAX_TRIAL_TIMEOUT_MS,
  MIN_TRIAL_TIMEOUT_MS,
  runRoleTrials,
  TrialRunError,
  type TrialRunReport,
} from './trials/runner.ts';
import { TransactionError } from './transaction.ts';
import { ROLES, type Catalog, type Group, type Listing, type Role, type Status } from './types.ts';

class UsageError extends Error {
  readonly detail?: string;

  constructor(detail?: string) {
    super(detail);
    this.detail = detail;
  }
}
class ReadError extends Error {}
class IntegrityError extends Error {}

type CliOptions = {
  help: boolean;
  json: boolean;
  demo: boolean;
  pylon?: string;
  perks?: string;
  perkules?: string;
  mine?: string;
  inventory?: string;
  plan: string[];
};

const STRING_FLAGS = new Set(['pylon', 'perks', 'perkules', 'mine', 'inventory', 'plan']);
const BOOLEAN_FLAGS = new Set(['help', 'json', 'demo']);
const INPUT_FLAGS = ['pylon', 'perks', 'perkules', 'mine', 'inventory', 'plan'] as const;

function usageFail(detail?: string): never {
  throw new UsageError(detail);
}

function parseCliArgs(args: readonly string[]): CliOptions {
  const options: CliOptions = { help: false, json: false, demo: false, plan: [] };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith('--') || token === '--') usageFail();
    const equals = token.indexOf('=');
    const flag = token.slice(2, equals === -1 ? undefined : equals);
    const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);

    if (BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== undefined || seen.has(flag)) usageFail();
      seen.add(flag);
      if (flag === 'help') options.help = true;
      if (flag === 'json') options.json = true;
      if (flag === 'demo') options.demo = true;
      continue;
    }

    if (!STRING_FLAGS.has(flag)) usageFail();
    let value: string;
    if (inlineValue !== undefined) {
      value = inlineValue;
    } else {
      index += 1;
      if (index >= args.length) usageFail();
      value = args[index];
    }
    if (value.length === 0 || value.startsWith('--')) usageFail();

    if (flag === 'plan') {
      options.plan.push(value);
      continue;
    }
    if (seen.has(flag)) usageFail();
    seen.add(flag);
    if (flag === 'pylon') options.pylon = value;
    if (flag === 'perks') options.perks = value;
    if (flag === 'perkules') options.perkules = value;
    if (flag === 'mine') options.mine = value;
    if (flag === 'inventory') options.inventory = value;
  }
  return options;
}

function helpText(): string {
  return `Codysseus offline catalog preview

Usage:
  node src/cli.ts --demo [--json]
  node src/cli.ts --pylon DIR --perks FILE [options]
  node src/cli.ts rank --demo
  node src/cli.ts rank --help
  node src/cli.ts setup preview --help
  node src/cli.ts team roster --help
  node src/cli.ts team run --help
  node src/cli.ts doctor --help
  node src/cli.ts trial --help
  node src/cli.ts observe --help

Required outside demo:
  --pylon DIR       Directory containing pinned plans.json and logins.json
  --perks FILE      Pinned perks JSON export

Optional inputs:
  --perkules FILE   Saved public GET /api/perks JSON
  --mine FILE       Local plan selection JSON
  --inventory FILE  Local inventory groups JSON
  --plan ID         Add a plan ID; repeatable

Output:
  --json            Emit exact Catalog JSON instead of text
  --help            Show this help

The CLI is offline. Access is unverified, selection is not entitlement, and no routing or activation is performed.`;
}

type RankCliOptions = {
  help: boolean;
  json: boolean;
  demo: boolean;
  publicCleared: boolean;
  diversifyProviders: boolean;
  catalog?: string;
  prices?: string;
  evidence?: string;
  id?: string;
  provider?: string;
  group?: Group;
  role?: Role;
  status?: Status;
};

const RANK_BOOLEAN_FLAGS = new Set(['help', 'json', 'demo', 'public-cleared', 'diversify-providers']);
const RANK_STRING_FLAGS = new Set(['catalog', 'prices', 'evidence', 'id', 'provider', 'group', 'role', 'status']);
const STATUSES: readonly Status[] = ['blocked', 'research', 'qualified'];

function parseRankCliArgs(args: readonly string[]): RankCliOptions {
  const options: RankCliOptions = {
    help: false,
    json: false,
    demo: false,
    publicCleared: false,
    diversifyProviders: false,
  };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith('--') || token === '--') usageFail();
    const equals = token.indexOf('=');
    const flag = token.slice(2, equals === -1 ? undefined : equals);
    const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);

    if (RANK_BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== undefined || seen.has(flag)) usageFail();
      seen.add(flag);
      if (flag === 'help') options.help = true;
      if (flag === 'json') options.json = true;
      if (flag === 'demo') options.demo = true;
      if (flag === 'public-cleared') options.publicCleared = true;
      if (flag === 'diversify-providers') options.diversifyProviders = true;
      continue;
    }

    if (!RANK_STRING_FLAGS.has(flag) || seen.has(flag)) usageFail();
    seen.add(flag);
    let value: string;
    if (inlineValue !== undefined) {
      value = inlineValue;
    } else {
      index += 1;
      if (index >= args.length) usageFail();
      value = args[index];
    }
    if (value.length === 0 || value.startsWith('--')) usageFail();

    if (flag === 'catalog') options.catalog = value;
    if (flag === 'prices') options.prices = value;
    if (flag === 'evidence') options.evidence = value;
    if (flag === 'id') options.id = value;
    if (flag === 'provider') options.provider = value;
    if (flag === 'group') {
      if (!INVENTORY_GROUPS.includes(value as Group)) usageFail();
      options.group = value as Group;
    }
    if (flag === 'role') {
      if (!ROLES.includes(value as Role)) usageFail();
      options.role = value as Role;
    }
    if (flag === 'status') {
      if (!STATUSES.includes(value as Status)) usageFail();
      options.status = value as Status;
    }
  }
  return options;
}

function rankHelpText(): string {
  return `Codysseus offline ranking

Usage:
  node src/cli.ts rank --demo [filters] [--diversify-providers] [--json]
  node src/cli.ts rank --catalog FILE --prices FILE [--evidence FILE] [filters] [--public-cleared] [--diversify-providers] [--json]

Filters:
  --id TEXT              Case-sensitive substring of the opaque model ID
  --provider NAME        Exact provider prefix before the first slash
  --group GROUP          free-private, free-public, or included-private
  --role ROLE            lead, coder, or reviewer; default all roles
  --status STATUS        blocked, research, or qualified

Tie-breaking:
  --diversify-providers  Round-robin providers in ascending lexical order within tied score buckets (default: exact lexical ID)

Attestation:
  --public-cleared       Per-run attestation that workspace, attachments, tools, and history are all nonconfidential

Output:
  --json                 Emit exact detailed ranking JSON
  --help                 Show this help

Ranking is offline and evidence-bound. It never verifies access, activates a model, or treats unknown rates as zero.`;
}

function renderRankSummaryTable(output: RankOutput): string {
  const rows: string[][] = [
    ['rows', String(output.summary.rows)],
    ['picks', String(output.picks.length)],
  ];
  for (const group of INVENTORY_GROUPS) {
    rows.push([`group.${group}`, String(output.summary.groups[group])]);
  }
  for (const priceKind of ['zero', 'nonzero', 'uncertain', 'conflict', 'incomplete', 'missing'] as const) {
    rows.push([`price.${priceKind}`, String(output.summary.prices[priceKind])]);
  }
  for (const role of output.roles) {
    for (const status of STATUSES) {
      rows.push([`role.${role}.${status}`, String(output.summary.roles[role][status])]);
    }
  }
  return renderTable(['Metric', 'Count'], rows);
}

function renderRankRealText(output: RankOutput): string {
  return `Codysseus rank summary
offline only | access unverified | no routing or activation

${renderRankSummaryTable(output)}

Privacy note: real-input text output is aggregate only. Use --json only when detailed local output is intended.`;
}

function renderRankDemoText(output: RankOutput): string {
  const pickRows = output.picks.map((pick) => [
    pick.group,
    pick.role,
    String(pick.rank),
    pick.label,
  ]);
  const assessmentRows = output.rows.flatMap((row) =>
    output.roles.flatMap((role) => {
      const assessment = row.roles[role];
      if (assessment === undefined) return [];
      return [[
        row.group,
        row.id,
        role,
        assessment.status,
        assessment.confidence,
        row.price?.kind ?? 'missing',
        assessment.reasons.join(',') || '(none)',
      ]];
    }),
  );
  return `Codysseus synthetic rank demo
offline only | synthetic data | access unverified | no routing or activation

Picks
${pickRows.length === 0 ? '(none)' : renderTable(['group', 'role', 'rank', 'pick'], pickRows)}

Assessments and reasons
${assessmentRows.length === 0 ? '(none)' : renderTable(['group', 'id', 'role', 'status', 'confidence', 'price', 'reasons'], assessmentRows)}

${renderRankSummaryTable(output)}`;
}

function loadRankingDemo() {
  return {
    catalog: assembleCatalogDetailed(loadDemo()).catalog,
    prices: readJson(demoPath('prices.example.json')),
    evidence: readJson(demoPath('evidence.example.json')),
  };
}

function runRank(args: readonly string[]): number {
  try {
    const options = parseRankCliArgs(args);
    if (options.help) {
      if (args.length !== 1) throw new UsageError();
      console.log(rankHelpText());
      return 0;
    }

    const hasCatalog = options.catalog !== undefined;
    const hasPrices = options.prices !== undefined;
    const hasEvidence = options.evidence !== undefined;
    if (options.demo && (hasCatalog || hasPrices || hasEvidence)) throw new UsageError();
    if (!options.demo && (!hasCatalog || !hasPrices)) throw new UsageError();

    const inputs = options.demo
      ? loadRankingDemo()
      : {
          catalog: readJson(options.catalog ?? ''),
          prices: readJson(options.prices ?? ''),
          evidence: options.evidence === undefined ? undefined : readJson(options.evidence),
        };
    const parsed = parseRanking(inputs.catalog, inputs.prices, inputs.evidence);
    const output = rank(parsed, {
      id: options.id,
      provider: options.provider,
      group: options.group,
      role: options.role,
      status: options.status,
      publicCleared: options.publicCleared,
      diversifyProviders: options.diversifyProviders,
    });
    if (options.json) {
      console.log(JSON.stringify(output, null, 2));
    } else {
      console.log((options.demo ? renderRankDemoText : renderRankRealText)(output));
    }
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error('error: invalid arguments; run rank with --help for usage');
      return 2;
    }
    if (error instanceof ReadError) {
      console.error('error: input file could not be read; check that it exists and is readable');
      return 1;
    }
    console.error('error: invalid input; check the catalog, prices, evidence, dates, rates, and sources');
    return 1;
  }
}

type SetupCliOptions = {
  help: boolean;
  json: boolean;
  demo: boolean;
  publicCleared: boolean;
  full: boolean;
  team: boolean;
  catalog?: string;
  inventory?: string;
  prices?: string;
  evidence?: string;
  acp?: string;
  acpDir?: string;
  group?: string;
  roster?: string;
  client?: string;
  sandbox?: string;
  workspaces: string[];
  port?: string;
  digest?: string;
  desktop?: string;
};

const SETUP_BOOLEAN_FLAGS = new Set(['help', 'json', 'demo', 'public-cleared', 'full', 'team']);
const SETUP_STRING_FLAGS = new Set(['catalog', 'inventory', 'prices', 'evidence', 'acp', 'acp-dir', 'group', 'roster', 'client', 'sandbox', 'workspace', 'port', 'digest', 'desktop']);

function parseSetupCliArgs(args: readonly string[]): SetupCliOptions {
  const options: SetupCliOptions = {
    help: false,
    json: false,
    demo: false,
    publicCleared: false,
    full: false,
    team: false,
    workspaces: [],
  };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith('--') || token === '--') usageFail();
    const equals = token.indexOf('=');
    const flag = token.slice(2, equals === -1 ? undefined : equals);
    const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);

    if (SETUP_BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== undefined || seen.has(flag)) usageFail();
      seen.add(flag);
      if (flag === 'help') options.help = true;
      if (flag === 'json') options.json = true;
      if (flag === 'demo') options.demo = true;
      if (flag === 'public-cleared') options.publicCleared = true;
      if (flag === 'full') options.full = true;
      if (flag === 'team') options.team = true;
      continue;
    }

    if (!SETUP_STRING_FLAGS.has(flag)) usageFail();
    if (flag !== 'workspace' && seen.has(flag)) usageFail();
    seen.add(flag);
    let value: string;
    if (inlineValue !== undefined) {
      value = inlineValue;
    } else {
      index += 1;
      if (index >= args.length) usageFail();
      value = args[index];
    }
    if (value.length === 0 || value.startsWith('--')) usageFail();

    if (flag === 'catalog') options.catalog = value;
    if (flag === 'inventory') options.inventory = value;
    if (flag === 'prices') options.prices = value;
    if (flag === 'evidence') options.evidence = value;
    if (flag === 'acp') options.acp = value;
    if (flag === 'acp-dir') options.acpDir = value;
    if (flag === 'group') options.group = value;
    if (flag === 'roster') options.roster = value;
    if (flag === 'client') options.client = value;
    if (flag === 'sandbox') options.sandbox = value;
    if (flag === 'workspace') options.workspaces.push(value);
    if (flag === 'port') options.port = value;
    if (flag === 'digest') options.digest = value;
    if (flag === 'desktop') options.desktop = value;
  }
  return options;
}

function setupHelpText(): string {
  return `Codysseus offline ACP setup preview

Usage:
  node src/cli.ts setup preview --demo [--public-cleared] [--full] [--json]
  node src/cli.ts setup preview|apply|rollback --demo --public-cleared --sandbox DIR --port N [--json] [--digest HEX]
  node src/cli.ts setup preview|apply|rollback --desktop GROUP --demo --sandbox DIR --port N [--digest HEX] [--public-cleared] [--full] [--json]
  node src/cli.ts setup preview --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]
  node src/cli.ts setup preview --desktop GROUP --workspace DIR --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]
  node src/cli.ts setup apply --desktop GROUP --workspace DIR --digest HEX --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]
  node src/cli.ts setup rollback --desktop GROUP --workspace DIR --digest HEX [--json]
  node src/cli.ts setup preview --desktop GROUP --workspace DIR --team --roster FILE --port N [--client CLIENT] --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--json]
  node src/cli.ts setup apply --desktop GROUP --workspace DIR --team --roster FILE --port N [--client CLIENT] --digest HEX --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--json]
  node src/cli.ts setup rollback --desktop GROUP --workspace DIR --team [--client CLIENT] --digest HEX [--json]
  node src/cli.ts setup preview --acp-dir DIR --workspace DIR [--workspace DIR ...] [--group GROUP] --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]
  node src/cli.ts setup apply --acp-dir DIR --workspace DIR [--workspace DIR ...] [--group GROUP] --digest HEX --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]
  node src/cli.ts setup rollback --acp-dir DIR [--group GROUP] --digest HEX [--json]

Output:
  --json            Emit JSON. Real-input output remains aggregate and redacts model identifiers
  --help            Show this help

Desktop GROUP and ACP --group are one of free-private, free-public, or included-private.
Team CLIENT is opencode-desktop (default) or devin-acp.
Real-input --workspace is project-scoped only (global AI app settings directories including OpenCode, Devin, legacy Windsurf/Cursor, and the 23-app lineup are always rejected) and aggregate-only.
Real-input --acp-dir accepts repeatable --workspace DIR (exact canonical allowlist, no globs or parent/child matches; single-workspace --desktop rejects repeats) and writes acp-*.json profiles with least-privilege policies, mode 0600, no providers block, and client devin-acp; global AI app directories (including OpenCode, Devin, legacy Windsurf now Devin Desktop / Antigravity, legacy Cursor now Grok Build, and the full 23-app lineup) are always rejected.
Activation is fail-closed: launch OpenCode 2.6.3, 2.6.6, or 2.6.7 with CODYSSEUS_CLIENT matching CLIENT or all models are removed and requests blocked.

The preview is offline. It never writes provider configuration, verifies access, activates a model, or treats observation as entitlement.`;
}

function renderSetupDemoText(profiles: readonly Profile[]): string {
  const choiceRows = profiles.flatMap((profile) =>
    profile.choices.map((choice) => [
      profile.group,
      choice.id,
      choice.label,
      choice.effort,
      choice.version,
      profile.defaultId === choice.id ? 'yes' : 'no',
    ]),
  );
  const blockerRows = profiles.map((profile) => [
    profile.group,
    profile.defaultId ?? '(none)',
    profile.blockers.join(',') || '(none)',
  ]);
  return `Codysseus synthetic ACP setup preview
offline only | synthetic data | no writes | access unverified

Choices
${choiceRows.length === 0 ? '(none)' : renderTable(['group', 'id', 'label', 'effort', 'version', 'default'], choiceRows)}

Profiles
${renderTable(['group', 'default', 'blockers'], blockerRows)}`;
}

function setupAggregate(profiles: readonly Profile[]) {
  return {
    mode: 'aggregate',
    groups: profiles.map((profile) => ({
      group: profile.group,
      choices: profile.choices.length,
      hasDefault: profile.defaultId !== null,
      blockers: profile.blockers,
    })),
    totals: {
      groups: profiles.length,
      choices: profiles.reduce((sum, profile) => sum + profile.choices.length, 0),
      defaults: profiles.filter((profile) => profile.defaultId !== null).length,
      blocked: profiles.filter((profile) => profile.blockers.length > 0).length,
    },
  };
}

function renderSetupRealText(profiles: readonly Profile[]): string {
  const aggregate = setupAggregate(profiles);
  return `Codysseus ACP setup summary
offline only | no writes | access unverified | aggregate only

${renderTable(['Metric', 'Count'], [
  ['groups', String(aggregate.totals.groups)],
  ['choices', String(aggregate.totals.choices)],
  ['defaults', String(aggregate.totals.defaults)],
  ['blocked.profiles', String(aggregate.totals.blocked)],
])}

${renderTable(['group', 'choices', 'default', 'blockers'], aggregate.groups.map((group) => [
  group.group,
  String(group.choices),
  group.hasDefault ? 'yes' : 'no',
  String(group.blockers.length),
]))}

Privacy note: real-input setup output is aggregate only and omits model identifiers and paths.`;
}

function loadSetupDemo() {
  return {
    catalog: assembleCatalogDetailed(loadDemo()).catalog,
    prices: readJson(demoPath('setup-prices.example.json')),
    evidence: readJson(demoPath('setup-evidence.example.json')),
    inventory: readJson(demoPath('inventory.json')),
    acp: readJson(demoPath('acp.example.json')),
  };
}

function setupPort(value: string | undefined): number {
  if (value === undefined || !/^\d+$/.test(value)) usageFail('port-invalid');
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) usageFail('port-invalid');
  return port;
}

function validDigestArgument(value: string | undefined): string {
  if (value === undefined) usageFail('digest-required');
  if (!/^[0-9a-f]{64}$/.test(value)) usageFail('digest-invalid');
  return value;
}

function setupDesktop(value: string | undefined): Group | undefined {
  if (value === undefined) return undefined;
  if (!INVENTORY_GROUPS.includes(value as Group)) usageFail('desktop-invalid');
  return value as Group;
}

function setupGroup(value: string | undefined): Group | undefined {
  if (value === undefined) return undefined;
  if (!INVENTORY_GROUPS.includes(value as Group)) usageFail('group-invalid');
  return value as Group;
}

function setupClient(value: string | undefined): TeamClient {
  if (value === undefined) return 'opencode-desktop';
  if (value !== 'opencode-desktop' && value !== 'devin-acp') usageFail('client-invalid');
  return value;
}

function renderSandboxText(action: string, value: unknown, desktop?: Group): string {
  return `Codysseus synthetic ${desktop === undefined ? 'ACP' : 'OpenCode Desktop'} sandbox ${action}
offline static verification only | synthetic data | no protocol run

${JSON.stringify(value, null, 2)}`;
}

function renderWorkspaceText(
  action: string,
  value: WorkspacePreview | SandboxApplyResult | SandboxRollbackResult,
  desktop: Group,
): string {
  const rows: string[][] = [['group', desktop]];
  if ('mode' in value) {
    rows.push(['digest', value.digest]);
    rows.push(['choices', String(value.choices)]);
    rows.push(['providers', String(value.providers)]);
    rows.push(['default', value.hasDefault ? 'yes' : 'no']);
    rows.push(['blockers', String(value.blockers.length)]);
    for (const change of value.changes) {
      rows.push([`change.${change.group}`, `${change.action} (${change.changedFields} fields)`]);
    }
  } else if ('verified' in value) {
    rows.push(['digest', value.digest ?? '(none)']);
    rows.push(['verified', value.verified ? 'yes' : 'no']);
  } else {
    rows.push(['restored', value.restored ? 'yes' : 'no']);
  }
  return `Codysseus OpenCode Desktop workspace ${action}
offline static verification only | aggregate only | no protocol run

${renderTable(['Metric', 'Value'], rows)}

Activation: launch OpenCode 2.6.3, 2.6.6, or 2.6.7 with CODYSSEUS_CLIENT=opencode-desktop; unmarked launches fail closed (all models removed).
Privacy note: real-input workspace output is aggregate only and omits model identifiers, provider names, and paths.`;
}

function renderTeamWorkspaceText(
  action: string,
  value: TeamWorkspacePreview | SandboxApplyResult | SandboxRollbackResult,
  desktop: Group,
  client: TeamClient,
  port?: number,
): string {
  const rows: string[][] = [['group', desktop], ['client', client]];
  const gateUrl = `http://127.0.0.1:${port === undefined ? '<port>' : String(port)}/team/authorize`;
  if ('mode' in value) {
    rows.push(['digest', value.digest]);
    rows.push(['workers', String(value.workers)]);
    rows.push(['providers', String(value.providers)]);
    rows.push(['agents.team', String(value.agents.team)]);
    rows.push(['agents.research', String(value.agents.research)]);
    rows.push(['agents.writer', String(value.agents.writer)]);
    rows.push(['agents.reviewer', String(value.agents.reviewer)]);
    rows.push(['blockers', String(value.blockers.length)]);
    for (const change of value.changes) {
      rows.push([`change.${change.group}`, `${change.action} (${change.changedFields} fields)`]);
    }
  } else if ('verified' in value) {
    rows.push(['digest', value.digest ?? '(none)']);
    rows.push(['verified', value.verified ? 'yes' : 'no']);
  } else {
    rows.push(['restored', value.restored ? 'yes' : 'no']);
  }
  return `Codysseus Team workspace ${action}
offline static verification only | aggregate only | no protocol run

${renderTable(['Metric', 'Value'], rows)}

Activation: launch OpenCode 2.6.3, 2.6.6, or 2.6.7 with CODYSSEUS_CLIENT=${client}, per-run CODYSSEUS_TEAM_TOKEN (64 lowercase hex chars), and an armed loopback createTeamGate listener serving POST ${gateUrl} (or use node src/cli.ts team run); unmarked, untokened, or ungated launches fail closed (all models removed or requests blocked).
Privacy note: real-input workspace output is aggregate only and omits model identifiers, provider names, families, pools, and paths.`;
}

function renderAcpProfilesText(
  action: string,
  value: AcpProfilesPreview | SandboxApplyResult | SandboxRollbackResult,
  group?: Group,
): string {
  const rows: string[][] = [['client', 'devin-acp'], ['scope', group ?? 'all']];
  if ('mode' in value) {
    rows.push(['digest', value.digest]);
    rows.push(['workspaces', String(value.workspaces)]);
    rows.push(['groups', String(value.totals.groups)]);
    rows.push(['choices', String(value.totals.choices)]);
    rows.push(['providers', String(value.totals.providers)]);
    rows.push(['defaults', String(value.totals.defaults)]);
    rows.push(['blocked', String(value.totals.blocked)]);
    for (const entry of value.groups) {
      rows.push([
        `group.${entry.group}`,
        `choices=${entry.choices} providers=${entry.providers} default=${entry.hasDefault ? 'yes' : 'no'} blockers=${entry.blockers.length}`,
      ]);
    }
    for (const change of value.changes) {
      rows.push([`change.${change.group}`, `${change.action} (${change.changedFields} fields)`]);
    }
  } else if ('verified' in value) {
    rows.push(['digest', value.digest ?? '(none)']);
    rows.push(['verified', value.verified ? 'yes' : 'no']);
  } else {
    rows.push(['restored', value.restored ? 'yes' : 'no']);
  }
  return `Codysseus Devin Desktop ACP profiles ${action}
offline static verification only | aggregate only | no protocol run

${renderTable(['Metric', 'Value'], rows)}

Activation: launch OpenCode 2.6.3, 2.6.6, or 2.6.7 with CODYSSEUS_CLIENT=devin-acp; unmarked launches fail closed (all models removed).
Privacy note: real-input ACP profile output is aggregate only and omits model identifiers, provider names, labels, and paths.`;
}

function runSetup(args: readonly string[]): number {
  try {
    if (args[0] === '--help' && args.length === 1) {
      console.log(setupHelpText());
      return 0;
    }
    const action = args[0];
    if (action !== 'preview' && action !== 'apply' && action !== 'rollback') throw new UsageError();
    const options = parseSetupCliArgs(args.slice(1));
    if (options.help) {
      if (args.length !== 2) throw new UsageError();
      console.log(setupHelpText());
      return 0;
    }

    const fileValues = [options.catalog, options.inventory, options.prices, options.evidence, options.acp];
    const hasFileInput = fileValues.some((value) => value !== undefined);
    const hasSandbox = options.sandbox !== undefined;
    const hasAcpDir = options.acpDir !== undefined;
    const hasWorkspace = options.workspaces.length > 0;
    if (hasAcpDir) {
      if (
        options.demo ||
        hasSandbox ||
        options.desktop !== undefined ||
        options.team ||
        options.roster !== undefined ||
        options.port !== undefined ||
        options.client !== undefined
      ) {
        throw new UsageError();
      }
      const group = setupGroup(options.group);
      if (action === 'preview' && options.digest !== undefined) usageFail('digest-forbidden');
      const digest = action === 'preview' ? undefined : validDigestArgument(options.digest);
      if (action === 'rollback') {
        if (hasFileInput || hasWorkspace || options.publicCleared || options.full) throw new UsageError();
        const result = rollbackAcpProfiles(options.acpDir ?? '', digest ?? '', group);
        if (options.json) console.log(JSON.stringify(result, null, 2));
        else console.log(renderAcpProfilesText(action, result, group));
        return 0;
      }
      if (
        options.workspaces.length === 0 ||
        options.catalog === undefined ||
        options.inventory === undefined ||
        options.prices === undefined
      ) {
        throw new UsageError();
      }
      validateAcpDirScope(options.acpDir ?? '', true);
      validateAcpWorkspacesScope(options.workspaces, true);
      const inputs = {
        catalog: readJson(options.catalog),
        inventory: readJson(options.inventory),
        prices: readJson(options.prices),
        evidence: options.evidence === undefined ? undefined : readJson(options.evidence),
        acp: options.acp === undefined ? undefined : readJson(options.acp),
      };
      const profiles = projectProfiles(inputs, {
        publicCleared: options.publicCleared,
        full: options.full,
      });
      const acpInput = {
        acpDir: options.acpDir ?? '',
        workspaces: options.workspaces,
        group,
        profiles,
        inputs,
        full: options.full,
        publicCleared: options.publicCleared,
      };
      const result = action === 'apply'
        ? applyAcpProfiles({ ...acpInput, digest: digest ?? '' })
        : previewAcpProfiles(acpInput);
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else console.log(renderAcpProfilesText(action, result, group));
      return 0;
    }

    if (options.group !== undefined) throw new UsageError();
    if (hasWorkspace) {
      if (options.demo || hasSandbox || options.workspaces.length !== 1) throw new UsageError();
      const workspace = options.workspaces[0];
      const desktop = setupDesktop(options.desktop);
      if (desktop === undefined) throw new UsageError();
      if (action === 'preview' && options.digest !== undefined) usageFail('digest-forbidden');
      const digest = action === 'preview' ? undefined : validDigestArgument(options.digest);
      if (options.team) {
        if (options.full) throw new UsageError();
        const client = setupClient(options.client);
        if (action === 'rollback') {
          if (hasFileInput || options.roster !== undefined || options.port !== undefined || options.publicCleared || options.full) {
            throw new UsageError();
          }
          const result = rollbackTeamWorkspace(workspace, desktop, client, digest ?? '');
          if (options.json) console.log(JSON.stringify(result, null, 2));
          else console.log(renderTeamWorkspaceText(action, result, desktop, client));
          return 0;
        }
        if (
          options.catalog === undefined ||
          options.inventory === undefined ||
          options.prices === undefined ||
          options.roster === undefined ||
          options.port === undefined
        ) {
          throw new UsageError();
        }
        const port = setupPort(options.port);
        validateWorkspaceScope(workspace, true);
        const inputs = {
          catalog: readJson(options.catalog),
          inventory: readJson(options.inventory),
          prices: readJson(options.prices),
          evidence: options.evidence === undefined ? undefined : readJson(options.evidence),
          acp: options.acp === undefined ? undefined : readJson(options.acp),
        };
        const roster = parseTeamRoster(readJson(options.roster));
        const profiles = projectProfiles(inputs, {
          publicCleared: options.publicCleared,
        });
        const teamInput = {
          workspace,
          desktop,
          client,
          port,
          profiles,
          inputs,
          roster,
          publicCleared: options.publicCleared,
        };
        const result = action === 'apply'
          ? applyTeamWorkspace({ ...teamInput, digest: digest ?? '' })
          : previewTeamWorkspace(teamInput);
        if (options.json) console.log(JSON.stringify(result, null, 2));
        else console.log(renderTeamWorkspaceText(action, result, desktop, client, port));
        return 0;
      }

      if (options.roster !== undefined || options.port !== undefined || options.client !== undefined) {
        throw new UsageError();
      }
      if (action === 'rollback') {
        if (hasFileInput || options.publicCleared || options.full) throw new UsageError();
        const result = rollbackWorkspace(workspace, desktop, digest ?? '');
        if (options.json) console.log(JSON.stringify(result, null, 2));
        else console.log(renderWorkspaceText(action, result, desktop));
        return 0;
      }
      if (options.catalog === undefined || options.inventory === undefined || options.prices === undefined) {
        throw new UsageError();
      }
      validateWorkspaceScope(workspace, true);
      const inputs = {
        catalog: readJson(options.catalog),
        inventory: readJson(options.inventory),
        prices: readJson(options.prices),
        evidence: options.evidence === undefined ? undefined : readJson(options.evidence),
        acp: options.acp === undefined ? undefined : readJson(options.acp),
      };
      const profiles = projectProfiles(inputs, {
        publicCleared: options.publicCleared,
        full: options.full,
      });
      const workspaceInput = {
        workspace,
        desktop,
        profiles,
        inputs,
        full: options.full,
        publicCleared: options.publicCleared,
      };
      const result = action === 'apply'
        ? applyWorkspace({ ...workspaceInput, digest: digest ?? '' })
        : previewWorkspace(workspaceInput);
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else console.log(renderWorkspaceText(action, result, desktop));
      return 0;
    }

    if (options.team || options.roster !== undefined || options.client !== undefined) throw new UsageError();
    const hasSandboxFlag = options.sandbox !== undefined || options.port !== undefined;
    if (options.demo && hasFileInput) throw new UsageError();
    if (!options.demo && (options.catalog === undefined || options.inventory === undefined || options.prices === undefined)) {
      throw new UsageError();
    }
    if (hasSandboxFlag && (options.sandbox === undefined || options.port === undefined)) throw new UsageError();
    if (hasSandboxFlag && !options.demo) throw new UsageError();
    if (action === 'preview' && options.digest !== undefined) usageFail('digest-forbidden');
    if (action !== 'preview' && (!options.demo || !hasSandboxFlag || hasFileInput)) throw new UsageError();
    const digest = action === 'preview' ? undefined : validDigestArgument(options.digest);
    const port = hasSandboxFlag ? setupPort(options.port) : undefined;
    const desktop = setupDesktop(options.desktop);
    if (desktop !== undefined && (!options.demo || !hasSandboxFlag || hasFileInput)) throw new UsageError();

    if (action === 'rollback') {
      const result = rollbackSandbox(options.sandbox ?? '', port ?? 0, digest ?? '', desktop);
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else console.log(renderSandboxText(action, result, desktop));
      return 0;
    }

    const inputs = options.demo
      ? loadSetupDemo()
      : {
          catalog: readJson(options.catalog ?? ''),
          inventory: readJson(options.inventory ?? ''),
          prices: readJson(options.prices ?? ''),
          evidence: options.evidence === undefined ? undefined : readJson(options.evidence),
          acp: options.acp === undefined ? undefined : readJson(options.acp),
        };
    const profiles = projectProfiles(inputs, {
      publicCleared: options.publicCleared,
      full: options.full,
    });

    if (hasSandboxFlag) {
      const sandboxInput = {
        root: options.sandbox ?? '',
        port: port ?? 0,
        profiles,
        inputs,
        full: options.full,
        desktop,
      };
      const result = action === 'apply'
        ? applySandbox({ ...sandboxInput, digest: digest ?? '' })
        : previewSandbox(sandboxInput);
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else console.log(renderSandboxText(action, result, desktop));
      return 0;
    }

    if (action !== 'preview') throw new UsageError();
    if (options.json) {
      console.log(JSON.stringify(options.demo ? profiles : setupAggregate(profiles), null, 2));
    } else {
      console.log((options.demo ? renderSetupDemoText : renderSetupRealText)(profiles));
    }
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.detail === undefined
        ? 'error: invalid arguments; run setup preview with --help for usage'
        : `error: ${error.detail}`);
      return 2;
    }
    if (error instanceof ReadError) {
      console.error('error: input file could not be read; check that it exists and is readable');
      return 1;
    }
    if (error instanceof SandboxError || error instanceof TransactionError) {
      console.error(`error: ${error.message}`);
      return 1;
    }
    console.error('error: invalid input; check the catalog, inventory, prices, evidence, observed snapshot, and sandbox');
    return 1;
  }
}

function sha256(raw: Buffer): string {
  return createHash('sha256').update(raw).digest('hex');
}

function readJson(path: string, expectedSha256?: string): unknown {
  let raw: Buffer;
  try {
    raw = readFileSync(path);
  } catch {
    throw new ReadError();
  }
  if (expectedSha256 !== undefined && sha256(raw) !== expectedSha256) {
    throw new IntegrityError();
  }
  try {
    return JSON.parse(raw.toString('utf8')) as unknown;
  } catch {
    throw new InputError();
  }
}

function renderTable(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const widths = headers.map((header, column) =>
    Math.max(header.length, ...rows.map((row) => row[column]?.length ?? 0)),
  );
  const line = (cells: readonly string[]): string =>
    cells.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join(' | ').trimEnd();
  const separator = widths.map((width) => '-'.repeat(width)).join('-+-');
  return [line(headers), separator, ...rows.map(line)].join('\n');
}

function renderItems(sections: readonly CatalogSection[]): string {
  const rows = sections.flatMap((section) =>
    section.items.map((item) => [
      section.source,
      item.kind,
      item.id,
      item.name,
      item.provider,
      item.overage,
      item.trainsOnData === null ? 'unknown' : String(item.trainsOnData),
      item.checked,
    ]),
  );
  if (rows.length === 0) return '(none)';
  return renderTable(['source', 'kind', 'id', 'name', 'provider', 'overage', 'trains', 'checked'], rows);
}

function renderListings(listings: readonly Listing[]): string {
  if (listings.length === 0) return '(none)';
  return renderTable(
    ['group', 'id', 'access'],
    listings.map((listing) => [listing.group, listing.id, listing.access]),
  );
}

function renderSummary(catalog: Catalog, sections: readonly CatalogSection[]): string {
  const rows = sections.map((section) => [section.source, String(section.items.length)]);
  for (const group of INVENTORY_GROUPS) {
    rows.push([group, String(catalog.listings.filter((row) => row.group === group).length)]);
  }
  rows.push(['Selected plan IDs', String(catalog.selectedPlanIds.length)]);
  return `Codysseus | Offline preview | Access unverified | No routing
${renderTable(['Source or group', 'Count'], rows)}
Use --json for details. Keep local selections private.`;
}

function renderText(catalog: Catalog, sections: readonly CatalogSection[]): string {
  const selected = catalog.selectedPlanIds.length === 0 ? '(none)' : catalog.selectedPlanIds.join(', ');
  return `Codysseus catalog preview
offline only | access unverified | no routing or activation

Items by source
${renderItems(sections)}

Listings by group
${renderListings(catalog.listings)}

Selected plan IDs
${selected}

Notes: every listing is unverified. Selected plan IDs are not entitlement. No ranking, routing, or activation is performed.`;
}

function demoPath(...parts: string[]): string {
  return fileURLToPath(new URL(`../examples/${parts.join('/')}`, import.meta.url));
}

function loadDemo() {
  return {
    pylonPlans: readJson(demoPath('pylon', 'plans.json')),
    pylonLogins: readJson(demoPath('pylon', 'logins.json')),
    perks: readJson(demoPath('perks.json')),
    perkules: readJson(demoPath('perkules.json')),
    mine: readJson(demoPath('mine.example.json')),
    inventory: readJson(demoPath('inventory.json')),
    manualPlanIds: [],
  };
}

type TeamRunCliOptions = {
  help: boolean;
  json: boolean;
  publicCleared: boolean;
  desktop?: string;
  workspace?: string;
  roster?: string;
  intent?: string;
  prompt?: string;
  testCmd?: string;
  client?: string;
  catalog?: string;
  inventory?: string;
  prices?: string;
  evidence?: string;
  acp?: string;
  timeoutMs?: string;
};

const TEAM_RUN_BOOLEAN_FLAGS = new Set(['help', 'json', 'public-cleared']);
const TEAM_RUN_STRING_FLAGS = new Set([
  'desktop',
  'workspace',
  'roster',
  'intent',
  'prompt',
  'test-cmd',
  'client',
  'catalog',
  'inventory',
  'prices',
  'evidence',
  'acp',
  'timeout-ms',
]);
const TEAM_INTENTS: readonly Intent[] = ['simple', 'research', 'change'];

function parseTeamRunCliArgs(args: readonly string[]): TeamRunCliOptions {
  const options: TeamRunCliOptions = {
    help: false,
    json: false,
    publicCleared: false,
  };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith('--') || token === '--') usageFail();
    const equals = token.indexOf('=');
    const flag = token.slice(2, equals === -1 ? undefined : equals);
    const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);

    if (TEAM_RUN_BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== undefined || seen.has(flag)) usageFail();
      seen.add(flag);
      if (flag === 'help') options.help = true;
      if (flag === 'json') options.json = true;
      if (flag === 'public-cleared') options.publicCleared = true;
      continue;
    }

    if (!TEAM_RUN_STRING_FLAGS.has(flag) || seen.has(flag)) usageFail();
    seen.add(flag);
    let value: string;
    if (inlineValue !== undefined) {
      value = inlineValue;
    } else {
      index += 1;
      if (index >= args.length) usageFail();
      value = args[index];
    }
    if (value.length === 0 || value.startsWith('--')) usageFail();

    if (flag === 'desktop') options.desktop = value;
    if (flag === 'workspace') options.workspace = value;
    if (flag === 'roster') options.roster = value;
    if (flag === 'intent') options.intent = value;
    if (flag === 'prompt') options.prompt = value;
    if (flag === 'test-cmd') options.testCmd = value;
    if (flag === 'client') options.client = value;
    if (flag === 'catalog') options.catalog = value;
    if (flag === 'inventory') options.inventory = value;
    if (flag === 'prices') options.prices = value;
    if (flag === 'evidence') options.evidence = value;
    if (flag === 'acp') options.acp = value;
    if (flag === 'timeout-ms') options.timeoutMs = value;
  }
  return options;
}

function teamRosterHelpText(): string {
  return `Codysseus deterministic Team roster planner

Usage:
  node src/cli.ts team roster --desktop GROUP --families FILE --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--out FILE] [--public-cleared] [--json]

Options:
  --desktop GROUP     free-private, free-public, or included-private
  --families FILE     Explicit { version: 1, models: [{ id, family, pool }] } metadata JSON
  --catalog FILE      Catalog JSON file
  --inventory FILE    Inventory groups JSON file
  --prices FILE       Prices sidecar JSON file
  --evidence FILE     Optional evidence sidecar JSON file
  --acp FILE          Optional observed ACP snapshot JSON file
  --out FILE          Atomically write mode 0600 roster.json (requires 0700 parent, no symlinks or global settings dirs)
  --public-cleared    Per-run attestation that workspace, attachments, tools, and history are all nonconfidential
  --json              Emit aggregate JSON summary only
  --help              Show this help

Exit codes:
  0                   Roster planned and validated (and written when --out is given)
  1                   Read, validation, disjoint-reviewer, or output safety error
  2                   Invalid arguments

Never guesses model families from IDs or vendor names; fails closed with no-disjoint-reviewer when no independent reviewer family qualifies.
Output is aggregate-only and omits model IDs, provider names, versions, families, pools, and paths.`;
}

function teamRunHelpText(): string {
  return `Codysseus real-input Team run driver

Usage:
  node src/cli.ts team run --desktop GROUP --workspace DIR --roster FILE --intent simple|research|change --prompt TEXT [--test-cmd CMD] [--client opencode-desktop|devin-acp] [--timeout-ms N] --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--json]
  node src/cli.ts team roster --help

Output:
  --json            Emit aggregate JSON only (omits model IDs, provider names, families, pools, prompts, test commands, and paths)
  --help            Show this help

Behavior:
  Starts a loopback createTeamGate(0) with a per-run 64-hex CODYSSEUS_TEAM_TOKEN for mutual HMAC-SHA256 challenge-response on /team/authorize (never written to disk or receipts), applies project-scoped opencode.json, runs fresh primary sessions per role on OpenCode 2.6.3, 2.6.6, or 2.6.7, optionally executes a bounded zero-shell --test-cmd on change intent (with CODYSSEUS_* and OPENCODE_* stripped), aborts immediately on any nonzero or missing step cost, and rolls back in finally.`;
}

function parseTeamRunIntent(value: string | undefined): Intent {
  if (value === undefined || !TEAM_INTENTS.includes(value as Intent)) usageFail('intent-invalid');
  return value as Intent;
}

function parseTeamRunTimeout(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value)) usageFail('timeout-invalid');
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1_000 || parsed > 600_000) usageFail('timeout-invalid');
  return parsed;
}

function renderTeamRunText(result: TeamRunResult): string {
  const rows: string[][] = [
    ['status', result.status],
    ['reason', result.reason],
    ['group', result.group],
    ['client', result.client],
    ['intent', result.intent],
    ['trace', result.trace.join(' -> ') || '(none)'],
    ['steps', String(result.steps)],
    ['costZero', result.costZero ? 'yes' : 'no'],
    ['testExecuted', result.testExecuted ? 'yes' : 'no'],
    ['testPassed', result.testPassed === null ? '(none)' : result.testPassed ? 'yes' : 'no'],
    ['gate.granted', String(result.gate.granted)],
    ['gate.denied', String(result.gate.denied)],
    ['gate.malformed', String(result.gate.malformed)],
    ['rolledBack', result.rolledBack ? 'yes' : 'no'],
  ];
  return `Codysseus Team run summary
aggregate only | loopback gate | rollback on exit

${renderTable(['Metric', 'Value'], rows)}

Privacy note: real-input team run output is aggregate only and omits model identifiers, provider names, families, pools, prompts, commands, and paths.`;
}

type TeamRosterCliOptions = {
  help: boolean;
  json: boolean;
  publicCleared: boolean;
  desktop?: string;
  families?: string;
  catalog?: string;
  inventory?: string;
  prices?: string;
  evidence?: string;
  acp?: string;
  out?: string;
};

const TEAM_ROSTER_BOOLEAN_FLAGS = new Set(['help', 'json', 'public-cleared']);
const TEAM_ROSTER_STRING_FLAGS = new Set([
  'desktop',
  'families',
  'catalog',
  'inventory',
  'prices',
  'evidence',
  'acp',
  'out',
]);

function parseTeamRosterCliArgs(args: readonly string[]): TeamRosterCliOptions {
  const options: TeamRosterCliOptions = {
    help: false,
    json: false,
    publicCleared: false,
  };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith('--') || token === '--') usageFail();
    const equals = token.indexOf('=');
    const flag = token.slice(2, equals === -1 ? undefined : equals);
    const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);

    if (TEAM_ROSTER_BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== undefined || seen.has(flag)) usageFail();
      seen.add(flag);
      if (flag === 'help') options.help = true;
      if (flag === 'json') options.json = true;
      if (flag === 'public-cleared') options.publicCleared = true;
      continue;
    }

    if (!TEAM_ROSTER_STRING_FLAGS.has(flag) || seen.has(flag)) usageFail();
    seen.add(flag);
    let value: string;
    if (inlineValue !== undefined) {
      value = inlineValue;
    } else {
      index += 1;
      if (index >= args.length) usageFail();
      value = args[index];
    }
    if (value.length === 0 || value.startsWith('--')) usageFail();

    if (flag === 'desktop') options.desktop = value;
    if (flag === 'families') options.families = value;
    if (flag === 'catalog') options.catalog = value;
    if (flag === 'inventory') options.inventory = value;
    if (flag === 'prices') options.prices = value;
    if (flag === 'evidence') options.evidence = value;
    if (flag === 'acp') options.acp = value;
    if (flag === 'out') options.out = value;
  }
  return options;
}

function renderTeamRosterText(report: TeamRosterReport): string {
  const rows: string[][] = [
    ['group', report.group],
    ['workers', String(report.workers)],
    ['providers', String(report.providers)],
    ['families', String(report.families)],
    ['pools', String(report.pools)],
    ['agents.team', String(report.agents.team)],
    ['agents.research', String(report.agents.research)],
    ['agents.writer', String(report.agents.writer)],
    ['agents.reviewer', String(report.agents.reviewer)],
    ['alternates.research', String(report.alternates.research)],
    ['alternates.writer', String(report.alternates.writer)],
    ['alternates.reviewer', String(report.alternates.reviewer)],
    ['reviewerFamiliesDisjoint', report.reviewerFamiliesDisjoint ? 'yes' : 'no'],
    ['validated', report.validated ? 'yes' : 'no'],
    ['written', report.written ? 'yes' : 'no'],
  ];
  return `Codysseus Team roster summary
aggregate only | cross-family disjoint | validated

${renderTable(['Metric', 'Value'], rows)}

Privacy note: team roster output is aggregate only and omits model identifiers, provider names, versions, families, pools, and paths.`;
}

function runTeamRosterCli(args: readonly string[]): number {
  try {
    const options = parseTeamRosterCliArgs(args);
    if (options.help) {
      if (args.length !== 1) throw new UsageError();
      console.log(teamRosterHelpText());
      return 0;
    }
    const desktop = setupDesktop(options.desktop);
    if (
      desktop === undefined ||
      options.families === undefined ||
      options.catalog === undefined ||
      options.inventory === undefined ||
      options.prices === undefined
    ) {
      throw new UsageError();
    }
    const inputs = {
      catalog: readJson(options.catalog),
      inventory: readJson(options.inventory),
      prices: readJson(options.prices),
      evidence: options.evidence === undefined ? undefined : readJson(options.evidence),
      acp: options.acp === undefined ? undefined : readJson(options.acp),
    };
    const families = readJson(options.families);
    const result = runTeamRoster({
      inputs,
      families,
      group: desktop,
      publicCleared: options.publicCleared,
      out: options.out,
    });
    if (options.json) console.log(JSON.stringify(result.report, null, 2));
    else console.log(renderTeamRosterText(result.report));
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.detail === undefined
        ? 'error: invalid arguments; run team roster with --help for usage'
        : `error: ${error.detail}`);
      return 2;
    }
    if (error instanceof ReadError) {
      console.error('error: input file could not be read; check that it exists and is readable');
      return 1;
    }
    if (error instanceof TeamRosterError) {
      console.error(`error: ${error.message}`);
      return 1;
    }
    console.error('error: invalid input; check the catalog, inventory, prices, evidence, observed snapshot, families, and output path');
    return 1;
  }
}

async function runTeam(args: readonly string[]): Promise<number> {
  if (args[0] === 'roster') return runTeamRosterCli(args.slice(1));
  try {
    if (args[0] === '--help' && args.length === 1) {
      console.log(teamRunHelpText());
      return 0;
    }
    if (args[0] !== 'run') throw new UsageError();
    const options = parseTeamRunCliArgs(args.slice(1));
    if (options.help) {
      if (args.length !== 2) throw new UsageError();
      console.log(teamRunHelpText());
      return 0;
    }
    const desktop = setupDesktop(options.desktop);
    if (desktop === undefined) throw new UsageError();
    const intent = parseTeamRunIntent(options.intent);
    const client = setupClient(options.client);
    const timeoutMs = parseTeamRunTimeout(options.timeoutMs);
    if (options.testCmd !== undefined && intent !== 'change') usageFail('test-cmd-forbidden');
    if (
      options.workspace === undefined ||
      options.roster === undefined ||
      options.prompt === undefined ||
      options.catalog === undefined ||
      options.inventory === undefined ||
      options.prices === undefined
    ) {
      throw new UsageError();
    }

    validateWorkspaceScope(options.workspace, true);
    const inputs = {
      catalog: readJson(options.catalog),
      inventory: readJson(options.inventory),
      prices: readJson(options.prices),
      evidence: options.evidence === undefined ? undefined : readJson(options.evidence),
      acp: options.acp === undefined ? undefined : readJson(options.acp),
    };
    const roster = parseTeamRoster(readJson(options.roster));
    const profiles = projectProfiles(inputs, { publicCleared: options.publicCleared });
    const result = await runTeamDriver({
      workspace: options.workspace,
      desktop,
      client,
      intent,
      prompt: options.prompt,
      testCmd: options.testCmd,
      timeoutMs,
      profiles,
      inputs,
      roster,
      publicCleared: options.publicCleared,
    });
    if (options.json) console.log(JSON.stringify(result, null, 2));
    else console.log(renderTeamRunText(result));
    return result.status === 'done' && result.costZero && result.rolledBack ? 0 : 1;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.detail === undefined
        ? 'error: invalid arguments; run team run with --help for usage'
        : `error: ${error.detail}`);
      return 2;
    }
    if (error instanceof ReadError) {
      console.error('error: input file could not be read; check that it exists and is readable');
      return 1;
    }
    if (error instanceof SandboxError || error instanceof TransactionError || error instanceof TeamRunError) {
      console.error(`error: ${error.message}`);
      return 1;
    }
    console.error('error: invalid input; check the catalog, inventory, prices, evidence, observed snapshot, roster, and workspace');
    return 1;
  }
}

type DoctorCliOptions = {
  help: boolean;
  json: boolean;
  workspaces: string[];
  acpDir?: string;
  prices?: string;
  evidence?: string;
  warnDays?: string;
};

const DOCTOR_BOOLEAN_FLAGS = new Set(['help', 'json']);
const DOCTOR_STRING_FLAGS = new Set(['workspace', 'acp-dir', 'prices', 'evidence', 'warn-days']);

function parseDoctorCliArgs(args: readonly string[]): DoctorCliOptions {
  const options: DoctorCliOptions = {
    help: false,
    json: false,
    workspaces: [],
  };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith('--') || token === '--') usageFail();
    const equals = token.indexOf('=');
    const flag = token.slice(2, equals === -1 ? undefined : equals);
    const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);

    if (DOCTOR_BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== undefined || seen.has(flag)) usageFail();
      seen.add(flag);
      if (flag === 'help') options.help = true;
      if (flag === 'json') options.json = true;
      continue;
    }

    if (!DOCTOR_STRING_FLAGS.has(flag)) usageFail();
    if (flag !== 'workspace' && seen.has(flag)) usageFail();
    seen.add(flag);
    let value: string;
    if (inlineValue !== undefined) {
      value = inlineValue;
    } else {
      index += 1;
      if (index >= args.length) usageFail();
      value = args[index];
    }
    if (value.length === 0 || value.startsWith('--')) usageFail();

    if (flag === 'workspace') options.workspaces.push(value);
    if (flag === 'acp-dir') options.acpDir = value;
    if (flag === 'prices') options.prices = value;
    if (flag === 'evidence') options.evidence = value;
    if (flag === 'warn-days') options.warnDays = value;
  }
  return options;
}

function parseWarnDays(value: string | undefined): number {
  if (value === undefined) return DEFAULT_WARN_DAYS;
  if (!/^\d+$/.test(value)) usageFail('warn-days-invalid');
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_WARN_DAYS) {
    usageFail('warn-days-invalid');
  }
  return parsed;
}

function doctorHelpText(): string {
  return `Codysseus offline preflight doctor

Usage:
  node src/cli.ts doctor [--workspace DIR ...] [--acp-dir DIR] [--prices FILE] [--evidence FILE] [--warn-days N] [--json]

Checks:
  OpenCode binary version against verified versions (2.6.3, 2.6.6, 2.6.7)
  Pinned plugin SHA-256 integrity (adapters/devin-acp/index.js)
  OPENCODE_* config environment override names (never values)
  --workspace DIR   Optional hygiene check (0700, symlinks, override files, stale lock); repeatable
  --acp-dir DIR     Optional ACP profile dir hygiene check (0700, symlinks, overrides, unmanaged 0600 profiles)
  --prices FILE     Optional price sidecar freshness check
  --evidence FILE   Optional evidence sidecar expiry and staleness check

Options:
  --warn-days N     Warning horizon in days (0 to ${MAX_WARN_DAYS}, default ${DEFAULT_WARN_DAYS})
  --json            Emit aggregate JSON only
  --help            Show this help

Exit codes:
  0                 All checks passed or warned
  1                 One or more checks failed
  2                 Invalid arguments

Doctor is strictly read-only, offline, and aggregate-only. It never modifies files, makes network requests, runs model completions, or prints raw paths, model IDs, or environment variable values.`;
}

function summarizeDoctorCheck(check: DoctorCheck): string {
  const details = check.details;
  if (check.id === 'opencode-version') {
    if (!details.found) return 'binary not found';
    return details.version === null ? 'version unreadable' : `version=${String(details.version)}`;
  }
  if (check.id === 'plugin-integrity') {
    return details.matches ? 'sha256 verified' : String(check.code);
  }
  if (check.id === 'env-overrides') {
    const names = Array.isArray(details.names) ? (details.names as string[]) : [];
    return names.length === 0 ? 'clean' : `blocking=${String(details.blockingCount)} advisory=${String(details.advisoryCount)} names=${names.join(',')}`;
  }
  if (check.id === 'workspace-hygiene' || check.id === 'acp-dir-hygiene') {
    const issues = Array.isArray(details.issues) ? (details.issues as string[]) : [];
    const base = `checked=${String(details.checked)} passed=${String(details.passed)} failed=${String(details.failed)}`;
    return issues.length === 0 ? base : `${base} issues=${issues.join(',')}`;
  }
  if (check.id === 'prices-freshness') {
    const kinds = (details.kinds !== null && typeof details.kinds === 'object')
      ? (details.kinds as Record<string, unknown>)
      : {};
    const incomplete = typeof kinds.incomplete === 'number' ? kinds.incomplete : 0;
    return `rows=${String(details.rows)} incomplete=${String(incomplete)} ageDays=${details.ageDays === null ? 'n/a' : String(details.ageDays)} future=${details.future ? 'yes' : 'no'} stale=${details.stale ? 'yes' : 'no'}`;
  }
  return `rows=${String(details.rows)} expired=${String(details.expired)} expiringSoon=${String(details.expiringSoon)} missingExpiry=${String(details.missingExpiry)} missingCheckedAt=${String(details.missingCheckedAt)} soonestDays=${details.soonestExpiryDays === null ? 'n/a' : String(details.soonestExpiryDays)}`;
}

function renderDoctorText(report: DoctorReport): string {
  const summaryRows: string[][] = [
    ['status', report.status],
    ['warnDays', String(report.warnDays)],
    ['checks', String(report.summary.total)],
    ['pass', String(report.summary.pass)],
    ['warn', String(report.summary.warn)],
    ['fail', String(report.summary.fail)],
  ];
  const checkRows = report.checks.map((check) => [
    check.id,
    check.status,
    check.code,
    summarizeDoctorCheck(check),
  ]);
  return `Codysseus preflight doctor
offline only | read-only | aggregate only

${renderTable(['Metric', 'Value'], summaryRows)}

${renderTable(['Check', 'Status', 'Code', 'Summary'], checkRows)}

Privacy note: doctor output is aggregate only and omits paths, model IDs, source URLs, and environment variable values.`;
}

function runDoctorCli(args: readonly string[]): number {
  try {
    const options = parseDoctorCliArgs(args);
    if (options.help) {
      if (args.length !== 1) throw new UsageError();
      console.log(doctorHelpText());
      return 0;
    }
    const warnDays = parseWarnDays(options.warnDays);
    const report = runDoctor({
      workspaces: options.workspaces,
      acpDir: options.acpDir,
      prices: options.prices,
      evidence: options.evidence,
      warnDays,
    });
    if (options.json) console.log(JSON.stringify(report, null, 2));
    else console.log(renderDoctorText(report));
    return report.status === 'fail' ? 1 : 0;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.detail === undefined
        ? 'error: invalid arguments; run doctor with --help for usage'
        : `error: ${error.detail}`);
      return 2;
    }
    console.error('error: doctor failed unexpectedly');
    return 1;
  }
}

type TrialCliOptions = {
  help: boolean;
  json: boolean;
  demo: boolean;
  group?: string;
  catalog?: string;
  prices?: string;
  out?: string;
  timeoutMs?: string;
};

const TRIAL_BOOLEAN_FLAGS = new Set(['help', 'json', 'demo']);
const TRIAL_STRING_FLAGS = new Set(['group', 'catalog', 'prices', 'out', 'timeout-ms']);

function parseTrialCliArgs(args: readonly string[]): TrialCliOptions {
  const options: TrialCliOptions = {
    help: false,
    json: false,
    demo: false,
  };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith('--') || token === '--') usageFail();
    const equals = token.indexOf('=');
    const flag = token.slice(2, equals === -1 ? undefined : equals);
    const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);

    if (TRIAL_BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== undefined || seen.has(flag)) usageFail();
      seen.add(flag);
      if (flag === 'help') options.help = true;
      if (flag === 'json') options.json = true;
      if (flag === 'demo') options.demo = true;
      continue;
    }

    if (!TRIAL_STRING_FLAGS.has(flag) || seen.has(flag)) usageFail();
    seen.add(flag);
    let value: string;
    if (inlineValue !== undefined) {
      value = inlineValue;
    } else {
      index += 1;
      if (index >= args.length) usageFail();
      value = args[index];
    }
    if (value.length === 0 || value.startsWith('--')) usageFail();

    if (flag === 'group') options.group = value;
    if (flag === 'catalog') options.catalog = value;
    if (flag === 'prices') options.prices = value;
    if (flag === 'out') options.out = value;
    if (flag === 'timeout-ms') options.timeoutMs = value;
  }
  return options;
}

function parseTrialTimeout(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value)) usageFail('timeout-invalid');
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < MIN_TRIAL_TIMEOUT_MS || parsed > MAX_TRIAL_TIMEOUT_MS) {
    usageFail('timeout-invalid');
  }
  return parsed;
}

function trialHelpText(): string {
  return `Codysseus deterministic zero-cost role trial harness

Usage:
  node src/cli.ts trial --demo [--group GROUP] [--out FILE] [--timeout-ms N] [--json]
  node src/cli.ts trial --catalog FILE --prices FILE [--group GROUP] [--out FILE] [--timeout-ms N] [--json]

Options:
  --demo            Run the 9-task suite offline against synthetic reference responses (no OpenCode call)
  --group GROUP     Restrict to free-private, free-public, or included-private (demo defaults to free-private)
  --catalog FILE    Catalog JSON file (required outside --demo)
  --prices FILE     Prices sidecar JSON file (required outside --demo)
  --out FILE        Write schema-valid evidence JSON with mode 0600 (never auto-sets policy checks)
  --timeout-ms N    Per-task timeout in ms (${MIN_TRIAL_TIMEOUT_MS} to ${MAX_TRIAL_TIMEOUT_MS}, default ${DEFAULT_TRIAL_TIMEOUT_MS})
  --json            Emit aggregate JSON report only
  --help            Show this help

Exit codes:
  0                 Completed with verified zero-cost steps
  1                 Stopped (nonzero cost, interruption, or runtime error)
  2                 Invalid arguments

Output is aggregate-only and omits model IDs, provider names, prompts, transcripts, and paths.
Attestation checks (entitlement, costCoverage, hardStop, region, retention, training, tools, context) are never auto-set.`;
}

function renderTrialText(report: TrialRunReport): string {
  const summaryRows: string[][] = [
    ['status', report.status],
    ['reason', report.reason],
    ['demo', report.demo ? 'yes' : 'no'],
    ['group', report.group],
    ['suiteVersion', String(report.suiteVersion)],
    ['models', String(report.models)],
    ['tasksRun', String(report.tasksRun)],
    ['steps', String(report.steps)],
    ['costZero', report.costZero ? 'yes' : 'no'],
    ['timeouts', String(report.timeouts)],
    ['errors', String(report.errors)],
    ['written', report.written ? 'yes' : 'no'],
    ['checksAutoSet', report.checksAutoSet ? 'yes' : 'no'],
  ];
  const roleRows = ROLES.map((role) => [
    role,
    String(report.roles[role].passed),
    String(report.roles[role].failed),
    String(report.roles[role].total),
  ]);
  return `Codysseus deterministic role trial summary
aggregate only | strict cost === 0 | checks never auto-set

${renderTable(['Metric', 'Value'], summaryRows)}

${renderTable(['Role', 'Passed', 'Failed', 'Total'], roleRows)}

Privacy note: trial output is aggregate only and omits model identifiers, prompts, transcripts, and paths.`;
}

async function runTrialCli(args: readonly string[]): Promise<number> {
  try {
    const options = parseTrialCliArgs(args);
    if (options.help) {
      if (args.length !== 1) throw new UsageError();
      console.log(trialHelpText());
      return 0;
    }

    const hasCatalog = options.catalog !== undefined;
    const hasPrices = options.prices !== undefined;
    if (options.demo && (hasCatalog || hasPrices)) throw new UsageError();
    if (!options.demo && (!hasCatalog || !hasPrices)) throw new UsageError();

    const group = setupGroup(options.group) ?? (options.demo ? 'free-private' : undefined);
    const timeoutMs = parseTrialTimeout(options.timeoutMs);
    const inputs = options.demo
      ? {
          catalog: assembleCatalogDetailed(loadDemo()).catalog,
          prices: readJson(demoPath('prices.example.json')),
        }
      : {
          catalog: readJson(options.catalog ?? ''),
          prices: readJson(options.prices ?? ''),
        };

    const result = await runRoleTrials({
      catalog: inputs.catalog,
      prices: inputs.prices,
      group,
      out: options.out,
      timeoutMs,
      demo: options.demo,
    });
    if (options.json) console.log(JSON.stringify(result.report, null, 2));
    else console.log(renderTrialText(result.report));
    return result.report.status === 'done' && result.report.costZero ? 0 : 1;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.detail === undefined
        ? 'error: invalid arguments; run trial with --help for usage'
        : `error: ${error.detail}`);
      return 2;
    }
    if (error instanceof ReadError) {
      console.error('error: input file could not be read; check that it exists and is readable');
      return 1;
    }
    if (error instanceof TrialRunError || error instanceof TeamRunError) {
      console.error(`error: ${error.message}`);
      return 1;
    }
    console.error('error: invalid input; check the catalog, prices, dates, rates, and output path');
    return 1;
  }
}

type ObserveCliOptions = {
  help: boolean;
  json: boolean;
  demo: boolean;
  fromCli: boolean;
  inventory?: string;
  modelsFile?: string;
  out?: string;
};

const OBSERVE_BOOLEAN_FLAGS = new Set(['help', 'json', 'demo', 'from-cli']);
const OBSERVE_STRING_FLAGS = new Set(['inventory', 'models-file', 'out']);
const MAX_MODELS_FILE_BYTES = 16 * 1024 * 1024;

function parseObserveCliArgs(args: readonly string[]): ObserveCliOptions {
  const options: ObserveCliOptions = {
    help: false,
    json: false,
    demo: false,
    fromCli: false,
  };
  const seen = new Set<string>();

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith('--') || token === '--') usageFail();
    const equals = token.indexOf('=');
    const flag = token.slice(2, equals === -1 ? undefined : equals);
    const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);

    if (OBSERVE_BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== undefined || seen.has(flag)) usageFail();
      seen.add(flag);
      if (flag === 'help') options.help = true;
      if (flag === 'json') options.json = true;
      if (flag === 'demo') options.demo = true;
      if (flag === 'from-cli') options.fromCli = true;
      continue;
    }

    if (!OBSERVE_STRING_FLAGS.has(flag) || seen.has(flag)) usageFail();
    seen.add(flag);
    let value: string;
    if (inlineValue !== undefined) {
      value = inlineValue;
    } else {
      index += 1;
      if (index >= args.length) usageFail();
      value = args[index];
    }
    if (value.length === 0 || value.startsWith('--')) usageFail();

    if (flag === 'inventory') options.inventory = value;
    if (flag === 'models-file') options.modelsFile = value;
    if (flag === 'out') options.out = value;
  }
  return options;
}

function readModelsFile(path: string): unknown {
  let size: number;
  try {
    const stat = statSync(path);
    if (!stat.isFile()) throw new ReadError();
    size = stat.size;
  } catch (error) {
    if (error instanceof ReadError) throw error;
    throw new ReadError();
  }
  if (size > MAX_MODELS_FILE_BYTES) throw new InputError();

  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    throw new ReadError();
  }
  if (Buffer.byteLength(raw, 'utf8') > MAX_MODELS_FILE_BYTES) throw new InputError();
  const trimmed = raw.trim();
  if (trimmed.length === 0) throw new InputError();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      throw new InputError();
    }
  }
  return raw;
}

function observeHelpText(): string {
  return `Codysseus local ACP observation snapshot exporter

Usage:
  node src/cli.ts observe --demo [--out FILE] [--json]
  node src/cli.ts observe --inventory FILE --models-file FILE [--out FILE] [--json]
  node src/cli.ts observe --inventory FILE --from-cli [--out FILE] [--json]

Options:
  --demo              Use synthetic inventory and model data (no OpenCode CLI call)
  --inventory FILE    Local inventory JSON to filter observed entries strictly against
  --models-file FILE  Explicit local OpenCode model export (JSON or plain lines)
  --from-cli          Run isolated offline opencode models --standalone dump
  --out FILE          Atomically write mode 0600 acp.json (requires 0700 parent, no symlinks or global settings dirs)
  --json              Emit aggregate JSON summary only
  --help              Show this help

Exit codes:
  0                   Snapshot built (and written when --out is given)
  1                   Read, validation, CLI dump, or output safety error
  2                   Invalid arguments

Offline/local only. Output is aggregate-only and omits model IDs, provider names, display names, and paths.
Observation metadata is never entitlement proof.`;
}

function renderObserveText(report: ObserveReport): string {
  const summaryRows: string[][] = [
    ['source', report.source],
    ['demo', report.demo ? 'yes' : 'no'],
    ['inventory', String(report.totals.inventory)],
    ['rawModels', String(report.totals.rawModels)],
    ['duplicates', String(report.totals.duplicates)],
    ['matched', String(report.totals.matched)],
    ['excluded', String(report.totals.excluded)],
    ['missing', String(report.totals.missing)],
    ['withEfforts', String(report.totals.withEfforts)],
    ['efforts', String(report.totals.efforts)],
    ['written', report.written ? 'yes' : 'no'],
  ];
  const groupRows = report.groups.map((group) => [
    group.group,
    String(group.inventory),
    String(group.observed),
    String(group.missing),
    String(group.withEfforts),
    String(group.efforts),
  ]);
  return `Codysseus ACP observation snapshot summary
offline only | aggregate only | observation is not entitlement

${renderTable(['Metric', 'Value'], summaryRows)}

${renderTable(['Group', 'Inventory', 'Observed', 'Missing', 'WithEfforts', 'Efforts'], groupRows)}

Privacy note: observe output is aggregate only and omits model identifiers, provider names, display names, and paths.`;
}

function runObserveCli(args: readonly string[]): number {
  try {
    const options = parseObserveCliArgs(args);
    if (options.help) {
      if (args.length !== 1) throw new UsageError();
      console.log(observeHelpText());
      return 0;
    }

    const hasInventory = options.inventory !== undefined;
    const hasModelsFile = options.modelsFile !== undefined;
    if (options.demo) {
      if (hasInventory || hasModelsFile || options.fromCli) throw new UsageError();
    } else {
      if (!hasInventory) throw new UsageError();
      if (hasModelsFile === options.fromCli) throw new UsageError();
    }

    const result = options.demo
      ? runObserve({
          inventory: readJson(demoPath('inventory.json')),
          rawModels: buildDemoObservedModels(),
          source: 'demo',
          demo: true,
          out: options.out,
        })
      : runObserve({
          inventory: readJson(options.inventory ?? ''),
          rawModels: options.fromCli ? undefined : readModelsFile(options.modelsFile ?? ''),
          source: options.fromCli ? 'from-cli' : 'models-file',
          fromCli: options.fromCli,
          out: options.out,
        });

    if (options.json) console.log(JSON.stringify(result.report, null, 2));
    else console.log(renderObserveText(result.report));
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.detail === undefined
        ? 'error: invalid arguments; run observe with --help for usage'
        : `error: ${error.detail}`);
      return 2;
    }
    if (error instanceof ReadError) {
      console.error('error: input file could not be read; check that it exists and is readable');
      return 1;
    }
    if (error instanceof ObserveError || error instanceof TeamRunError) {
      console.error(`error: ${error.message}`);
      return 1;
    }
    console.error('error: invalid input; check the inventory, models export, and output path');
    return 1;
  }
}

async function run(args: readonly string[]): Promise<number> {
  if (args[0] === 'rank') return runRank(args.slice(1));
  if (args[0] === 'setup') return runSetup(args.slice(1));
  if (args[0] === 'team') return runTeam(args.slice(1));
  if (args[0] === 'doctor') return runDoctorCli(args.slice(1));
  if (args[0] === 'trial') return runTrialCli(args.slice(1));
  if (args[0] === 'observe') return runObserveCli(args.slice(1));
  try {
    const options = parseCliArgs(args);
    if (options.help) {
      if (args.length !== 1) throw new UsageError();
      console.log(helpText());
      return 0;
    }

    const hasInputFlag = INPUT_FLAGS.some((flag) =>
      flag === 'plan' ? options.plan.length > 0 : options[flag] !== undefined,
    );
    if (options.demo && hasInputFlag) throw new UsageError();
    if (!options.demo && (options.pylon === undefined || options.perks === undefined)) throw new UsageError();

    const inputs = options.demo
      ? loadDemo()
      : {
          pylonPlans: readJson(`${options.pylon}/plans.json`, PYLON_PIN.files['plans.json']),
          pylonLogins: readJson(`${options.pylon}/logins.json`, PYLON_PIN.files['logins.json']),
          perks: readJson(options.perks ?? '', PERKS_PIN.files['dist/perks.json']),
          perkules: options.perkules === undefined ? undefined : readJson(options.perkules),
          mine: options.mine === undefined ? undefined : readJson(options.mine),
          inventory: options.inventory === undefined ? undefined : readJson(options.inventory),
          manualPlanIds: options.plan,
        };

    const detailed = assembleCatalogDetailed(inputs);
    if (options.json) {
      console.log(JSON.stringify(detailed.catalog, null, 2));
    } else {
      console.log((options.demo ? renderText : renderSummary)(detailed.catalog, detailed.sections));
    }
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error('error: invalid arguments; run with --help for usage');
      return 2;
    }
    if (error instanceof ReadError) {
      console.error('error: input file could not be read; check that it exists and is readable');
      return 1;
    }
    if (error instanceof IntegrityError) {
      console.error('error: input integrity check failed; use the pinned upstream export');
      return 1;
    }
    console.error('error: invalid input; check the file structure, required fields, and pinned export');
    return 1;
  }
}

process.exitCode = await run(process.argv.slice(2));
