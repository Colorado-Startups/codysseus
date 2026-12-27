# Codysseus

| ✅ Quickstart | 📦 Output |
| --- | --- |
| `npm run demo` | Grouped synthetic listings, all `unverified` (`node bin/codysseus.mjs --demo`) |
| `npm run rank:demo` | Synthetic picks with assessments and reasons (`node bin/codysseus.mjs rank --demo`) |
| `node bin/codysseus.mjs setup preview --demo --public-cleared --json` | Three synthetic profiles, no writes |

Requires Node.js 24 or newer. No install is needed for the demo because the CLI has no runtime dependencies. `bin/codysseus.mjs` is the executable CLI entrypoint (`codysseus` bin field) and delegates directly to `src/cli.ts`; both `node bin/codysseus.mjs` and `node src/cli.ts` work identically. In this quickstart, `--public-cleared` only unlocks the synthetic `free-public` profile; it is not an attestation about real data. See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [THREAT-MODEL.md](THREAT-MODEL.md), [llms.txt](llms.txt), and [LICENSE](LICENSE).

```mermaid
flowchart LR
  A[📦 pinned exports] --> H[🔐 SHA-256 pins]
  H --> V[✅ allowlist validation]
  V --> C[🧾 catalog JSON]
  C --> J[🔗 exact group and ID joins]
  P[💲 price sidecar] --> J
  E[🧪 evidence sidecar] --> J
  J --> R[🏁 role status and picks]
  D[🧪 synthetic demo] --> V
```

## Package entrypoints and ESM exports

Codysseus ships as an ESM package with `"private": true`, zero runtime dependencies, and direct Node.js `>=24` type-stripping (no build step required). Automatic npm publication is disabled until explicit owner approval per [CONTRIBUTING.md](CONTRIBUTING.md).

| Entrypoint | Target | Primary exports |
| --- | --- | --- |
| `codysseus` (`bin`) | `bin/codysseus.mjs` | Executable CLI entrypoint (`#!/usr/bin/env node`) delegating to `src/cli.ts` |
| `codysseus` (`.`) | `src/index.ts` | `assembleCatalog`, `assembleCatalogDetailed`, `parseRanking`, `rank`, `projectProfiles`, workspace/ACP/team preview, apply, and rollback helpers, `createTeam`, `createTeamGate`, `parseTeamRoster`, `parseWorker`, `parseFamilyMetadata`, `planTeamRoster`, `runTeamRoster`, `TeamRosterError`, `validateTeamRosterOutputPath`, `writeTeamRosterAtomic0600`, `runTeamDriver`, `runDoctor`, `buildObservedSnapshot`, `runObserve`, `ObserveError`, `TRIAL_SUITE`, `evaluateTrialTask`, `runRoleTrials`, `verifyPluginDigest`, error classes, and constants |
| `codysseus/catalog` | `src/catalog.ts` | `assembleCatalog`, `assembleCatalogDetailed` |
| `codysseus/rank` | `src/rank.ts` | `rank` |
| `codysseus/setup` | `src/setup.ts` | `projectProfiles` |
| `codysseus/team` | `src/team.ts` | `createTeam`, `createTeamGate`, `parseTeamRoster`, `parseWorker` |
| `codysseus/doctor` | `src/doctor.ts` | `runDoctor`, `DEFAULT_WARN_DAYS`, `MAX_WARN_DAYS` |

| Packaging contract | Rule |
| --- | --- |
| Tarball allowlist | `files` restricts `npm pack --dry-run` to `bin/`, `src/`, `adapters/`, `examples/`, `LICENSE`, `README.md`, and `package.json` |
| Excluded files | `tests/`, `.github/`, `tools/`, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `THREAT-MODEL.md`, `llms.txt`, `tsconfig.json`, `package-lock.json`, and local private artifacts are excluded |
| Verification | `tests/package.test.ts` checks `bin` execution, package self-imports, unexported subpath blocking, and `npm pack --dry-run --json` hygiene |

## Commands

| Command | Result |
| --- | --- |
| `node src/cli.ts --pylon DIR --perks FILE [--perkules FILE] [--mine FILE] [--inventory FILE] [--plan ID] [--json]` | Preview pinned exports |
| `node src/cli.ts rank --catalog FILE --prices FILE [--evidence FILE] [filters] [--public-cleared] [--diversify-providers] [--json]` | Rank local catalog and sidecars |
| `node src/cli.ts doctor [--workspace DIR ...] [--acp-dir DIR] [--prices FILE] [--evidence FILE] [--warn-days N] [--json]` | Read-only preflight check for OpenCode version, plugin digest, env overrides, dir hygiene, and sidecar expiry |
| `node src/cli.ts trial --demo [--group GROUP] [--out FILE] [--timeout-ms N] [--json]` | Run the built-in 9-task role trial suite offline against synthetic reference responses |
| `node src/cli.ts trial --catalog FILE --prices FILE [--group GROUP] [--out FILE] [--timeout-ms N] [--json]` | Run isolated zero-cost role trials via OpenCode and emit optional `0600` evidence JSON |
| `node src/cli.ts observe --demo [--out FILE] [--json]` | Export a synthetic schema-valid `acp.json` snapshot (optional atomic `0600` write) |
| `node src/cli.ts observe --inventory FILE (--models-file FILE \| --from-cli) [--out FILE] [--json]` | Filter a local model export or isolated CLI dump against `inventory.json` and export optional `0600` `acp.json` |
| `node src/cli.ts team roster --desktop GROUP --families FILE --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--out FILE] [--public-cleared] [--json]` | Deterministically plan and validate a cross-family-disjoint `roster.json` with optional atomic `0600` write |

For detailed synthetic JSON, run `node src/cli.ts --demo --json` or `node src/cli.ts rank --demo --json`. Ranking filters also work with `--demo`.

In catalog mode, `--pylon DIR` expects `plans.json` and `logins.json` directly inside `DIR`. Both `--pylon` and `--perks` are required outside catalog `--demo`; ranking mode uses its own inputs. Catalog `--demo` cannot be combined with input flags. `--plan` may repeat. Ranking flags do not repeat.

## Preflight doctor

| Command pattern | Writes | Proof boundary |
| --- | --- | --- |
| `node src/cli.ts doctor [--workspace DIR ...] [--acp-dir DIR] [--prices FILE] [--evidence FILE] [--warn-days N] [--json]` | None | Strictly read-only, offline, aggregate-only preflight summary |

| Contract | Meaning |
| --- | --- |
| Offline and read-only | Never modifies files, makes network requests, or runs OpenCode completions |
| Version and plugin pin | Checks installed OpenCode version against `VERIFIED_VERSIONS` (`2.6.3`, `2.6.6`, `2.6.7`) and verifies `adapters/devin-acp/index.js` SHA-256 against `PLUGIN_DIGEST` |
| Env override scan | Reports conflicting `OPENCODE_*` config environment variable names only, never values (blocking desktop overrides fail; other `OPENCODE_*CONFIG*` names warn) |
| Directory hygiene | Optional repeatable `--workspace DIR` and `--acp-dir DIR` checks enforce `0700` ownership, no symlinks, global settings guards, override files, stale `.codysseus.lock`, and unmanaged config/profile modes |
| Sidecar freshness | Optional `--prices FILE` and `--evidence FILE` checks validate standalone schemas and flag expired, future, stale, incomplete, or expiring-soon rows (`--warn-days N`, `0` to `3650`, default `14`) |
| Redaction and exit codes | Text and `--json` stdout/stderr omit paths, model IDs, price scopes, source URLs, and env values; exits `0` on `pass`/`warn`, `1` on hard `fail`, and `2` on invalid arguments |

## Deterministic zero-cost role trials

| Mode | Command pattern | Writes | Proof boundary |
| --- | --- | --- | --- |
| Demo suite | `node src/cli.ts trial --demo [--group GROUP] [--out FILE] [--timeout-ms N] [--json]` | Optional `0600` evidence JSON only | Offline evaluator check against synthetic reference responses (no OpenCode call) |
| Real opt-in suite | `node src/cli.ts trial --catalog FILE --prices FILE [--group GROUP] [--out FILE] [--timeout-ms N] [--json]` | Optional `0600` evidence JSON only | Isolated `opencode run --standalone --archived --format json` sessions with strict `step_finish.cost === 0` abort |

| Role | Tasks | Grading method |
| --- | ---: | --- |
| `lead` | 3 | Deterministic exact-key JSON checks for DAG topological order and critical path, incident triage, and least-privilege routing |
| `coder` | 3 | Pure JavaScript functions graded in an isolated `node --permission` child process with `vm` timeouts, cross-realm JSON comparisons, no input mutation, and nonce-verified verdicts |
| `reviewer` | 3 | Deterministic exact-key JSON verdict and category checks covering a cost-bypass bug, a command-injection bug, and a clean fail-closed guard |

| Contract | Meaning |
| --- | --- |
| Eligible candidates | Runs only zero-priced, non-future listings (skips nonzero, uncertain, incomplete, missing, future prices, and blocked `auto`/`latest`/`free-router` aliases) |
| Strict zero-cost abort | Reuses `resolveOpenCodeBinary`, `parseOpenCodeEventLine`, and process-group termination from `src/team-run.ts`; any nonzero, negative, null, string, or missing `step_finish.cost` immediately kills the child process, exits `stopped` (`nonzero-cost`), and skips writing `--out` |
| Isolated runtime | Runs each task in a fresh disposable `0700` temp directory with a fresh `ses_cd_trial_*` session ID, strips `CODYSSEUS_*` and `OPENCODE_*CONFIG*` env vars, and removes the temp dir in `finally` |
| Hardened `0600` output | Validates `--out` against symlinks, non-file targets, and guarded global AI settings paths before running; stages and atomically renames mode `0600` JSON valid under `parseRanking` |
| No auto-attestation | Writes `checks: {}` and `kind: "role"` results only; operator-attested checks (`entitlement`, `costCoverage`, `hardStop`, `region`, `retention`, `training`, `tools`, `context`) are never auto-set to `true` |
| Strict redaction | Text and `--json` stdout/stderr remain aggregate-only and omit model IDs, provider names, prompts, transcripts, and paths; exits `0` on verified zero-cost completion, `1` on abort/error, and `2` on invalid arguments |

## Local ACP observation snapshot exporter

| Mode | Command pattern | Writes | Proof boundary |
| --- | --- | --- | --- |
| Synthetic demo | `node src/cli.ts observe --demo [--out FILE] [--json]` | Optional `0600` `acp.json` only | Offline synthetic model list matching `examples/inventory.json` |
| File transform | `node src/cli.ts observe --inventory FILE --models-file FILE [--out FILE] [--json]` | Optional `0600` `acp.json` only | Pure offline parse, normalize, deduplicate, and strict inventory filter |
| Isolated CLI dump | `node src/cli.ts observe --inventory FILE --from-cli [--out FILE] [--json]` | Optional `0600` `acp.json` only | Isolated `opencode models --standalone` run with remote model fetches disabled |

| Contract | Meaning |
| --- | --- |
| Offline and local only | Never fetches remote catalogs; `--from-cli` runs in a disposable `0700` temp directory with `OPENCODE_DISABLE_MODELS_FETCH=true`, `OPENCODE_DISABLE_AUTOUPDATE=true`, and stripped `CODYSSEUS_*` and `OPENCODE_*CONFIG*` env vars |
| Strict schema and filter | Accepts OpenCode `GET /model` arrays, wrapped `{ models }`/`{ data }` lists, `{ providers }` configs, `models.json` maps, existing `{ version: 1, groups }` snapshots, and plain-line `opencode models --standalone` output; excludes unknown IDs outside `inventory.json`, deduplicates IDs and efforts deterministically, preserves `inventory.json` order, never fabricates missing efforts, and validates output through `parseAcp` |
| Hardened `0600` write | Refuses symlinks (target, parent, and non-OS ancestors), hardlinks (`nlink !== 1`), non-file targets, root/home directories, guarded global AI settings directories, and parent directories looser than `0700`; stages and atomically renames mode `0600` JSON |
| Observation boundary | Output is observation metadata only, never entitlement proof |
| Strict redaction | Text and `--json` stdout/stderr remain aggregate-only and omit model IDs, provider names, display names, and paths; exits `0` on success, `1` on runtime/safety failure, and `2` on invalid arguments |

## ACP setup projection and sandbox

| Mode | Command pattern | Writes | Proof boundary |
| --- | --- | --- | --- |
| Synthetic projection | `node src/cli.ts setup preview --demo --public-cleared [--full] [--json]` | None | Offline synthetic projection |
| Real projection | `node src/cli.ts setup preview --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]` | None | Aggregate-only output, even with `--json` |
| Sandbox preview | `node src/cli.ts setup preview --demo --public-cleared --sandbox DIR --port N --json` | None | Digest plus redacted field diffs |
| Sandbox apply | `node src/cli.ts setup apply --demo --public-cleared --sandbox DIR --port N --digest HEX --json` | Three managed files in `DIR` | Static verification of installed JSON |
| Sandbox rollback | `node src/cli.ts setup rollback --demo --sandbox DIR --port N --digest HEX --json` | Restores the recorded prior state | Receipt-bound undo |
| Optional probe | `node tests/desktop-probe.mjs` | Disposable workspace writes | macOS-only local ACP binary probe with a loopback recorder, not a UI test |

Real setup output redacts model identifiers and input paths. `--public-cleared` is a per-run public-data attestation. `--full` shows every role-qualified row; ranked mode shows the union of qualified role picks.

### Sandbox reproduction

Requires Python 3 for digest extraction.

```sh
root=$(mktemp -d "${TMPDIR:-/tmp}/codysseus-demo-XXXXXX")
mkdir -m 700 "$root/workspace"
preview=$(node src/cli.ts setup preview --demo --public-cleared --sandbox "$root" --port 49152 --json)
digest=$(printf '%s' "$preview" | python3 -c 'import json,sys; print(json.load(sys.stdin)["digest"])')
node src/cli.ts setup apply --demo --public-cleared --sandbox "$root" --port 49152 --digest "$digest" --json
node src/cli.ts setup rollback --demo --sandbox "$root" --port 49152 --digest "$digest" --json
```

Use a fresh private temporary directory with a real `workspace` subdirectory. Do not point `--sandbox` at a real settings directory or project workspace.

| Contract | Meaning |
| --- | --- |
| Observed snapshot | `examples/acp.example.json` is data-only local input, not a live ACP read or entitlement proof |
| Pinned plugin | `adapters/devin-acp/index.js` is pinned by SHA-256 before rendering and again during static verification |
| Loopback endpoint | Loopback endpoint only. No provider credentials. |
| Static verification | Checks installed JSON structure, policies, defaults, labels, variants, scope, overrides, and plugin hash |
| Protocol proof | Not performed by setup apply; rollback remains independent of evidence and override files |
| Integration boundary | No native UI integration or upgrade path. Sandbox, catalog, rank, doctor, and `setup` commands stay offline and never start a server; opt-in real-input `setup apply`/`rollback` writes scoped local configs, `team run` starts an ephemeral loopback `createTeamGate(0)` listener on `127.0.0.1` for the run duration, and the opt-in macOS loopback probes below are separate diagnostics |
| Desktop probe | Optional macOS ACP binary diagnostic over a loopback recorder, not a UI probe; it proves nothing about Devin UI behavior |
| Manual effort | Synthetic manual effort selection is required before a prompt |
| Undo depth | Sandbox rollback is one-step receipt undo |
| Local paths | Keep local catalogs, evidence, observations, sandboxes, and transcripts out of Git |

The sandbox rejects non-demo input, non-synthetic providers, profile blockers, unsafe roots, missing workspaces, override files, and real OpenCode configuration locations.

## Opt-in real-input workspace setup

| Mode | Command pattern | Writes | Proof boundary |
| --- | --- | --- | --- |
| Workspace preview | `node src/cli.ts setup preview --desktop GROUP --workspace DIR --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]` | None | Aggregate counts and digest only (profiles with blockers are rejected before preview) |
| Workspace apply | `node src/cli.ts setup apply --desktop GROUP --workspace DIR --digest HEX --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]` | `DIR/opencode.json` and receipt | Static verification of installed JSON and plugin SHA-256 |
| Workspace rollback | `node src/cli.ts setup rollback --desktop GROUP --workspace DIR --digest HEX [--json]` | Restores the recorded prior state | Receipt-bound, group-checked one-step undo |

| Contract | Meaning |
| --- | --- |
| Target scope | Requires an existing non-symlink directory owned by the current user with no group/other permission bits (`0700` or stricter); rejects root and home directories |
| Global settings guard | Unconditionally rejects real OpenCode global settings directories (`~/.config/opencode`, `~/.opencode`, `~/Library/Application Support/opencode`, `$XDG_CONFIG_HOME/opencode`, and children) because project-scoped `opencode.json` binds the plugin to one workspace directory and would block models in other projects |
| Activation (fail-closed) | OpenCode `2.6.3`, `2.6.6`, or `2.6.7` must be launched with `CODYSSEUS_CLIENT=opencode-desktop` for the scoped workspace config; unmarked Desktop launches intentionally fail closed by removing all models and blocking all requests so unmanaged launches cannot bypass profile scope |
| Policy & plugin | Denies `provider.use`, `mcp.use`, and `websearch.use`, allows only verified providers from the chosen group, sets `update: "disable"`, and pins `adapters/devin-acp/` by SHA-256 with `client: "opencode-desktop"` |
| Strict redaction | Text and `--json` stdout/stderr remain aggregate-only and omit model IDs, provider names, labels, and paths |
| Overrides & undo | Rejects `opencode.jsonc`, `.opencode`, unmanaged `opencode.json`, and `OPENCODE_*CONFIG*` environment overrides on preview/apply; rollback bypasses overlays while enforcing receipt integrity and group match |

## Opt-in real-input Devin Desktop ACP profiles

| Mode | Command pattern | Writes | Proof boundary |
| --- | --- | --- | --- |
| ACP preview | `node src/cli.ts setup preview --acp-dir DIR --workspace DIR [--workspace DIR ...] [--group GROUP] --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]` | None | Aggregate counts (including `workspaces`) and digest only (blocked profiles fail closed) |
| ACP apply | `node src/cli.ts setup apply --acp-dir DIR --workspace DIR [--workspace DIR ...] [--group GROUP] --digest HEX --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--full] [--json]` | `DIR/acp-*.json` (`0600`) and receipt | Static verification of mode `0600`, canonical `workspaces` allowlist, least-privilege policies, absence of `providers`, and plugin SHA-256 |
| ACP rollback | `node src/cli.ts setup rollback --acp-dir DIR [--group GROUP] --digest HEX [--json]` | Restores the recorded prior state | Receipt-bound, client-checked, group-checked one-step undo |

| Contract | Meaning |
| --- | --- |
| Target scope | Requires existing non-symlink `DIR` and every `--workspace` owned by the current user with no group/other permission bits (`0700` or stricter); rejects root, home directories, and control characters |
| Workspace allowlist | `--acp-dir` accepts repeatable `--workspace DIR`, deduplicates and sorts canonical paths into `options.workspaces`, and binds the digest to the sorted allowlist; `adapters/devin-acp/` matches exact listed paths only (no globs, parent matches, or child matches) and keeps single `options.workspace` compatible for `--desktop`. Single-workspace `--desktop` rejects repeated `--workspace` |
| Global settings guard | Unconditionally rejects global OpenCode, Devin, legacy Windsurf (now Devin Desktop / Antigravity), legacy Cursor (now Grok Build), and all other listed AI desktop/CLI directories (`~/.config/opencode`, `~/.opencode`, `~/Library/Application Support/opencode`, `$XDG_CONFIG_HOME/opencode`, `~/.windsurf`, `~/.devin`, `~/Library/Application Support/Devin`, `~/Library/Application Support/Windsurf`, and the 23-app guard list below, plus children) |
| Group selection | Omitting `--group` targets all three `acp-{free-private,free-public,included-private}.json` files via per-file atomic replace and fails closed if any group is blocked (an abrupt `SIGKILL` mid-commit leaves `.codysseus.lock` and fails closed for manual cleanup); passing `--group GROUP` targets only `acp-GROUP.json` with an isolated receipt (`.codysseus-acp-GROUP.json`) |
| Least-privilege policies | Denies `provider.use`, `mcp.use`, and `websearch.use`, allows only verified providers from the group, sets `update: "disable"`, omits any `providers` block, and pins `adapters/devin-acp/` by SHA-256 with `client: "devin-acp"` |
| Activation (fail-closed) | OpenCode `2.6.3`, `2.6.6`, or `2.6.7` must be launched with `CODYSSEUS_CLIENT=devin-acp` for a listed workspace; unmarked launches or unlisted directories fail closed by removing all models and blocking all requests |
| Strict redaction | Text and `--json` stdout/stderr remain aggregate-only (reporting `workspaces` count only) and omit model IDs, provider names, labels, and paths |
| Overrides & undo | Rejects `opencode.json`, `opencode.jsonc`, `.opencode`, unmanaged selected `acp-*.json`, and desktop `OPENCODE_*` config environment overrides on preview/apply; rollback bypasses overlays while enforcing receipt integrity, `client: "devin-acp"`, and group match |

### Real-input Team workspace

| Mode | Command pattern | Writes | Proof boundary |
| --- | --- | --- | --- |
| Team preview | `node src/cli.ts setup preview --desktop GROUP --workspace DIR --team --roster FILE --port N [--client opencode-desktop\|devin-acp] --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--json]` | None | Aggregate counts and digest only (validates top-5 picks, version/effort match, and disjoint reviewer family) |
| Team apply | `node src/cli.ts setup apply --desktop GROUP --workspace DIR --team --roster FILE --port N [--client opencode-desktop\|devin-acp] --digest HEX --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--json]` | `DIR/opencode.json` and receipt | Static verification of installed JSON, permissions, policies, and plugin SHA-256 |
| Team rollback | `node src/cli.ts setup rollback --desktop GROUP --workspace DIR --team [--client opencode-desktop\|devin-acp] --digest HEX [--json]` | Restores the recorded prior state | Receipt-bound undo requiring matching group, client, and team mode |

The roster file is `{ "version": 1, "workers": [...] }` where each worker has exact keys `agent`, `group`, `id`, `version`, `effort`, `family`, and `pool` (for example `alpha-vendor/lead-a`, `beta-vendor/writer-a`, `gamma-vendor/reviewer-a`). Extra fields such as `trials` and duplicate worker IDs are rejected.

| Contract | Meaning |
| --- | --- |
| Fail-closed gate | `adapters/devin-acp/` requires OpenCode `2.6.3`, `2.6.6`, or `2.6.7`, matching `CODYSSEUS_CLIENT`, exact workspace directory, exact `(agent, id, effort)` match, and mutual HMAC-SHA256 authentication using per-run `CODYSSEUS_TEAM_TOKEN` (64 lowercase hex chars, never written to disk or receipts) with HTTP `204` and signed `x-codysseus-auth` from `POST http://127.0.0.1:<port>/team/authorize` (`createTeamGate` in `src/team.ts`) |
| Least-privilege policies | Denies `provider.use`, `mcp.use`, and `websearch.use`, allowing only providers referenced by the validated roster; omits any `providers` block |
| Agent permissions | `team` denies all tools (`steps: 1`); `research` and `reviewer` allow `read` only; `writer` allows `edit` only; `shell`, `subagent`, and `external_directory` remain denied across all specialist and manual modes |
| Strict redaction | Text and `--json` stdout/stderr remain aggregate-only and omit model IDs, provider names, families, pools, and paths |
| Rollback isolation | Ordinary rollback cannot undo a team workspace, and team rollback requires matching `group`, `client`, and team mode |

### Deterministic Team roster planner

| Mode | Command pattern | Writes | Proof boundary |
| --- | --- | --- | --- |
| Team roster | `node src/cli.ts team roster --desktop GROUP --families FILE --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--out FILE] [--public-cleared] [--json]` | Optional `0600` `roster.json` only | Offline deterministic selection validated via `parseTeamRoster` and `createTeam`, aggregate-only summary |

The families sidecar is `{ "version": 1, "models": [{ "id", "family", "pool" }] }` with exact keys, unique valid IDs, and trimmed non-empty `family` and `pool` strings.

| Contract | Meaning |
| --- | --- |
| Explicit metadata only | Never guesses or infers model families or pools from model IDs or vendor prefixes; models absent from `--families` are skipped |
| Top-5 qualification and exact joins | Consumes `projectProfiles` and `rank` picks (top 5 per role in the target group) with exact `(version, effort)` joins |
| Cross-family diversity | Selects 1 `team` (`lead`), 1 `research` (`lead`), 1 `writer` (`coder`), and 1 disjoint-family `reviewer` (`reviewer`) plus up to 1 alternate per specialist role (`research`, `writer`, `reviewer`); compares families case-insensitively and backtracks when a greedy writer overlaps with the only independent reviewer family |
| Fail-closed validation | Fails closed with `no-disjoint-reviewer` when no independent reviewer family qualifies (and `profile-blocked`, `no-qualified-team`, `no-qualified-research`, or `no-qualified-writer` otherwise); verifies output through both `parseTeamRoster` and `createTeam` before returning |
| Hardened `0600` write | Refuses symlinks (target, parent, and non-OS ancestors), hardlinks (`nlink !== 1`), non-file targets, root/home dirs, guarded global AI settings dirs, and parent dirs looser than `0700`; stages and atomically renames mode `0600` JSON |
| Strict redaction | Text and `--json` stdout/stderr remain aggregate-only and omit model IDs, provider names, versions, families, pools, and paths; exits `0` on success, `1` on runtime/validation/safety failure, and `2` on invalid arguments |

### Real-input Team run

| Mode | Command pattern | Writes | Proof boundary |
| --- | --- | --- | --- |
| Team run | `node src/cli.ts team run --desktop GROUP --workspace DIR --roster FILE --intent simple\|research\|change --prompt TEXT [--test-cmd CMD] [--client opencode-desktop\|devin-acp] [--timeout-ms N] --catalog FILE --inventory FILE --prices FILE [--evidence FILE] [--acp FILE] [--public-cleared] [--json]` | Scoped `DIR/opencode.json` for the run duration, rolled back in `finally` | Aggregate trace, step count, `$0` cost check, gate counters, and rollback status |

| Contract | Meaning |
| --- | --- |
| Loopback gate | Starts `createTeamGate(0)` on `127.0.0.1` with a per-run `CODYSSEUS_TEAM_TOKEN` for mutual HMAC-SHA256 challenge-response (passed only via child env, never written to `opencode.json`, receipts, or logs), applies the team workspace with the bound port, and closes the gate before rollback |
| Fresh primary sessions | Runs `opencode run --standalone --archived --session <id> --agent <agent> --model <model> --format json` per handoff on verified OpenCode `2.6.3`, `2.6.6`, or `2.6.7` with `CODYSSEUS_CLIENT` matching `--client`; appends `#<effort>` only for non-default effort |
| Bounded host test | Optional `--test-cmd` (allowed only on `--intent change`) is tokenized without a shell, rejects unquoted shell metacharacters, strips `OPENCODE_*` and `CODYSSEUS_*`, limits stdout and stderr volume (aborts past 64 KiB), and stops before review on failure |
| Strict zero-cost abort | Every `step_finish` event must report finite numeric `cost === 0`; any nonzero, null, or missing cost disarms the gate, terminates the child process immediately, and exits with `status: "stopped"` and `reason: "nonzero-cost"` |
| Strict redaction | Text and `--json` stdout/stderr remain aggregate-only and omit model IDs, provider names, families, pools, prompts, test commands, and paths |
| Guaranteed rollback | Restores prior workspace state via `rollbackTeamWorkspace` inside `finally`, including on errors, failed checks, cost aborts, and `SIGINT`/`SIGTERM` |

## Guarded AI Desktop Apps & CLIs

Real-input workspace and ACP profile writes refuse to target global configuration directories for these 23 AI app families (open-source and open-weight first, latest 2026 names):

| App Family | Group | Surfaces | Guarded Global Paths |
| --- | --- | --- | --- |
| Hermes | Open | Desktop, CLI | `~/.hermes` |
| Goose | Open | Desktop, CLI | `~/.config/goose` |
| OpenClaw | Open | Desktop, CLI | `~/.openclaw` |
| OpenHands | Open | Agent Canvas Desktop, CLI | `~/.openhands` |
| OpenCode | Open | Desktop, CLI | `~/.config/opencode`, `~/.opencode`, `~/Library/Application Support/opencode`, `$XDG_CONFIG_HOME/opencode` |
| Mistral Vibe | Open | Desktop, CLI (`vibe-acp`) | `~/.vibe` |
| Kilo Code | Open | Desktop, IDE, CLI | `~/.config/kilo` |
| Cline | Open | Desktop, IDE, CLI | `~/.cline` |
| Jan | Open | Desktop, CLI | `~/.jan`, `~/Library/Application Support/Jan` |
| Zed | Open | IDE | `~/.config/zed`, `~/Library/Application Support/Zed` |
| AnythingLLM | Open | Desktop | `~/Library/Application Support/AnythingLLM` |
| Ollama | Open | Desktop, CLI | `~/.ollama` |
| LM Studio | Open | Desktop, CLI | `~/.lmstudio`, `~/Library/Application Support/LM Studio` |
| BoodleBox | Commercial | Desktop / Web | Remote web Connectors only (no local global config dir) |
| Claude | Commercial | Claude Desktop / Cowork, Claude Code CLI | `~/.claude`, `~/Library/Application Support/Claude` |
| Gemini | Commercial | Gemini Desktop / Web, Gemini CLI | `~/.gemini` |
| Antigravity | Commercial | Desktop / IDE, `agy` CLI (legacy Windsurf) | `~/.antigravity`, `~/.gemini`, `~/Library/Application Support/Antigravity`, `~/.windsurf` |
| ChatGPT & Codex | Commercial | ChatGPT Desktop, Codex Desktop, Codex CLI | `~/.codex` |
| Grok Build | Commercial | Desktop / IDE, CLI (legacy Cursor) | `~/.grok`, `~/.cursor`, `~/Library/Application Support/Cursor` |
| Devin | Commercial | Devin Desktop / IDE, CLI (legacy Windsurf) | `~/.devin`, `~/Library/Application Support/Devin`, `~/.windsurf`, `~/Library/Application Support/Windsurf` |
| GitHub Copilot | Commercial | Desktop App, VS Code IDE, Copilot CLI | `~/.copilot` |
| Microsoft Copilot | Commercial | Desktop App / Teams, `wiqd` CLI | Remote M365 Connectors (no local global config dir) |
| Kiro | Commercial | IDE, `kiro-cli` | `~/.kiro` |

## OpenCode Desktop synthetic workspace

| Boundary | Contract |
| --- | --- |
| Workspace | One synthetic private workspace with one managed `workspace/opencode.json` |
| Group | Exactly `free-private`, `free-public`, or `included-private` |
| Public clearance | `--public-cleared` is required for `free-public` preview and apply, never for rollback |
| Client marker | Managed plugin options use `opencode-desktop`; the pin is checked before use |
| Endpoint | Loopback only, with no provider credentials |
| Default effort | Unchanged default effort stays blocked until an explicit qualified effort is selected |
| Undo | One-step undo only, scoped by the receipt inside the same private workspace |
| Probe | `node tests/opencode-probe.mjs` runs two projects on one isolated macOS Desktop backend, with separate loopback recorders |
| Expected diagnostic | On OpenCode 2.6.3, 2.6.6, or 2.6.7, the synthetic loopback probe passes profile switch, reload, restart, session checks and rollback with 15 allowed requests and 0 prohibited requests. |
| Native proof | Not established. The probe sets `CODYSSEUS_CLIENT=opencode-desktop` only in its test process and does not test the native picker, favorites, or UI behavior. |
| Scope | Synthetic loopback fixtures only, never a real project or provider. |

Never point these commands at real projects, real settings directories, reused sessions, or existing OpenCode state. Use fresh temporary workspaces and fresh sessions only. Requires Python 3 for digest extraction.

```sh
root=$(mktemp -d "${TMPDIR:-/tmp}/codysseus-desktop-XXXXXX")
mkdir -m 700 "$root/workspace"
group=free-private
preview=$(node src/cli.ts setup preview --desktop "$group" --demo --sandbox "$root" --port 49152 --json)
digest=$(printf '%s' "$preview" | python3 -c 'import json,sys; print(json.load(sys.stdin)["digest"])')
node src/cli.ts setup apply --desktop "$group" --demo --sandbox "$root" --port 49152 --digest "$digest" --json
node src/cli.ts setup rollback --desktop "$group" --demo --sandbox "$root" --port 49152 --digest "$digest" --json
```

For `group=free-public`, add `--public-cleared` to the preview and apply commands only. Rollback uses the digest and group already bound in the managed receipt. On reapply, use the undo digest returned by apply, not the new preview digest. A null digest means no undo remains.

## Synthetic Team handoffs

| Run from the repository root | Scope on OpenCode 2.6.3, 2.6.6, or 2.6.7 |
| --- | --- |
| `node tests/desktop-probe.mjs --team` | Devin ACP protocol, not the native picker |
| `node tests/opencode-probe.mjs --team` | OpenCode Desktop backend, not the native UI |
| Expected diagnostic | 19 scenarios, 36 recorded model requests, 0 prohibited completions, and one expected stale-session rejection before dispatch. |

These counts are synthetic diagnostic expectations, not readiness evidence. Native product behavior is not established.

Team is the default only in the disposable `free-private` demo. Ordinary profiles still default to Build and deny child agents. The local coordinator starts a fresh primary session per handoff and selects the exact model and effort. Build and Plan remain manual controls.

| Scripted path | Model requests | Proof |
| --- | ---: | --- |
| Direct answer | 1 | No specialist |
| Research | 3 | A read-only worker returns a fixture marker |
| Change | 5 | One writer, one host content check and a different-family reviewer reading the result |

The remaining requests exercise failures and controls. A missing reviewer or exhausted pool stops before dispatch. A failed check, blocked review or timeout never replays an edit. No agent gets a shell. The fixture uses [explicit families and shared pools](examples/team.example.json), not live access claims. Budgets and the 60-second cooldown are local to one coordinator. Only one same-group alternate can be selected before work begins.

The loopback recorder scripts model replies, including throttling and review. It does not test a provider's rate limits or replace independent code review. Each probe rolls back its project config and removes its own disposable home. These probes stay synthetic; opt-in real-input workspace, ACP profile, and Team `apply`/`rollback` and `team run` commands are separate and documented above.

## Ranking inputs

| File | Shape | Required rules |
| --- | --- | --- |
| Catalog | `{items, selectedPlanIds, listings}` | Only `listings` are read. Each row has a legitimate group, opaque ID, and `access: "unverified"` |
| Prices | `{checkedAt, scope, rows[]}` | One snapshot date and scope. Rows carry `group`, `id`, HTTPS `source`, `classification`, `input`, `output`, and `request` |
| Evidence | `{version: 1, rows[]}` | Rows carry identity, optional metadata, `checks`, and per-role trial `roles` |

Sidecar examples: [`examples/prices.example.json`](examples/prices.example.json) and [`examples/evidence.example.json`](examples/evidence.example.json). Local schemas: [`examples/inventory.json`](examples/inventory.json) and [`examples/mine.example.json`](examples/mine.example.json). Treat captures, local selections, transcripts, and JSON output as private. Keep them outside Git.

### Price validity

| Rule | Effect |
| --- | --- |
| Any positive input, output, or request rate | `nonzero`, blocked |
| Missing or null text input or output rate | `uncertain`, blocked |
| Zero text rates with missing or null request rate | `incomplete`, research only |
| Zero text and request rates | `zero`, eligible when evidence qualifies |
| Rates disagree with stated classification | `conflict`, blocked |
| Missing price row | Research gap, never zero |

Accepted `classification` strings are exactly `zero listed text rates`, `nonzero list price`, and `uncertain`. Rates are finite nonnegative numbers or unsigned decimal strings. Strings are scanned lexically for zero. In string rates, exponents, signs, and malformed values are rejected. Negative and nonfinite numeric rates are rejected. Dates are calendar dates interpreted as UTC, or ISO times with `Z` or an explicit offset, including fractional seconds.

### Evidence validity and trial attestation

| Input kind | Confidence | Allowed attestation |
| --- | --- | --- |
| `coding-agent` | High | Normalized comparable coding-agent trials, such as the methodology documented by [Artificial Analysis](https://artificialanalysis.ai/methodology/coding-agents-benchmarking) |
| `role` | Medium | Normalized comparable trials for the stated role, with the same task suite, seed policy, budget, tools, and scoring |
| `synthetic` | Low | Synthetic or seeded review trials that are explicitly labeled and still normalized |
| missing | None | Research gap |

| Check | Meaning when `true` |
| --- | --- |
| `entitlement` | Entitlement policy is independently confirmed as met |
| `costCoverage` | Cost and quota coverage policy is independently confirmed as met |
| `hardStop` | Hard-stop or overage protection policy is independently confirmed as met |
| `region` | Regional availability and use policy is independently confirmed as met |
| `retention` | Retention policy is independently confirmed as met |
| `training` | Training policy is independently confirmed as satisfied |
| `tools` | Tool-use policy and required tool posture are independently confirmed as met |
| `context` | Context and prompt-size policy is independently confirmed as met |

A true check means the policy is independently confirmed as met. In particular, `training` means the applicable training policy is satisfied; it does not mean permission to train.

The person preparing evidence attests that only normalized comparable role trials are entered. A lead, coder, or reviewer result must mean the same role across rows. Role runs can inspect the produced patch, debugging trace, and seeded review outcome. Do not mix unlike benchmarks, copy outcomes across roles, infer capability from marketing offers, or transfer evidence across model aliases. Version, effort, source, snapshot date, expiry, checks, and role results are all required before qualification.

## Ranking policy

| Condition | Status |
| --- | --- |
| Nonzero, uncertain, or conflicting price | Blocked |
| Explicit `false` safety or access check | Blocked |
| Future price, evidence, or result date | Blocked |
| Evidence expiry at or before the run time | Blocked |
| Public group without `--public-cleared` | Blocked |
| Auto, free-router, or latest alias | Blocked |
| Zero passed trials | Blocked |
| Missing price, request rate, true check, metadata, source, date, expiry, or role result | Research |
| Everything present, current, zero priced, and passing | Qualified |

`--public-cleared` is a per-run attestation that the workspace, attachments, tools, and history are all nonconfidential. It is never saved in data. Evidence older than the price snapshot or older than a result is stale and research only. There is no arbitrary TTL; expiry applies to the complete evidence snapshot.

Picks are verified qualified rows only. Within each group and role, picks sort by result kind (`coding-agent`, then `role`, then `synthetic`), pass fraction descending, and sample total descending. Ties break by exact ID ascending in JavaScript string order, not locale rules. Passing `--diversify-providers` (`diversifyProviders: true` in `Filters`) instead round-robins providers deterministically in ascending lexical order within each equal `(kind, reduced pass fraction, sample total)` tie bucket without changing the score or confidence hierarchy. At most five picks appear per group and role. Rows always retain the complete filtered list.

## Ranking flags

| Flag | Meaning |
| --- | --- |
| `--id TEXT` | Case-sensitive substring match on the opaque model ID |
| `--provider NAME` | Exact provider prefix before the first slash |
| `--group GROUP` | Exact `free-private`, `free-public`, or `included-private` |
| `--role ROLE` | One of `lead`, `coder`, or `reviewer`; default is all |
| `--status STATUS` | Keep only matching role assessments and drop empty rows |
| `--public-cleared` | Per-run public-data clearance attestation |
| `--diversify-providers` | Round-robin providers in ascending lexical order within tied score buckets (default: exact lexical ID) |
| `--json` | Emit detailed machine-readable output |

Text output is intentionally privacy-preserving for real inputs: aggregate counts only, no model IDs. The synthetic demo is detailed because it contains no private data. Use `--json` only when detailed local output is intended. Failures emit no partial output and no input paths.

## Input pins

| Input | Upstream pin | Required SHA-256 |
| --- | --- | --- |
| Pylon `plans.json` | [`08b4e0aa8f5c3e56e15fd8d118c9bae523b59716`](https://github.com/SoulCraft-Org/pylon/blob/08b4e0aa8f5c3e56e15fd8d118c9bae523b59716/catalog/plans.json) | `2f7d0e7955ec9062d9282956ebbc1d597af0d25e0ed13116b45e055ed4587957` |
| Pylon `logins.json` | [`08b4e0aa8f5c3e56e15fd8d118c9bae523b59716`](https://github.com/SoulCraft-Org/pylon/blob/08b4e0aa8f5c3e56e15fd8d118c9bae523b59716/catalog/logins.json) | `2384a10244530ba9f5a2f152c051f264b18adf51053a1c3149061c8080d4d5b6` |
| Perks `dist/perks.json` | [`eb56ab955eee081fad9071b5c7979a21c64f9ca2`](https://github.com/Colorado-Startups/perks/blob/eb56ab955eee081fad9071b5c7979a21c64f9ca2/dist/perks.json) | `22978c8b2e380ee96c20f092549d48c0566c29cf931aaa9ce3d1a76c41c8ccf3` |
| Perkules response contract | [`1918dc629daa75ce010cd27788c68e822a4270d5`](https://github.com/Colorado-Startups/perkules/blob/1918dc629daa75ce010cd27788c68e822a4270d5/worker/src/index.ts) | Public `GET /api/perks` shape |

## Output contract

| Field | Rule |
| --- | --- |
| `items` | Allowlisted `plan`, `guide`, `perk`, or `hub` rows only |
| `selectedPlanIds` | Sorted union of `have === true` plus `status === "use"` rows and repeated `--plan` IDs |
| `listings` | Inventory entries grouped only under `free-private`, `free-public`, and `included-private` |
| `access` | Always `unverified`; the CLI never infers access |
| Ranking `rows` | One row per filtered listing, with projected evidence metadata and per-role assessments |
| Ranking `picks` | Up to five verified qualified rows per group and role |
| Ranking `summary` | Counts by group, price kind, role, and status after filters |
| Failure | No partial output, no input paths, no raw parser errors |

## Design influences

| Source | Influence |
| --- | --- |
| [Artificial Analysis coding-agent methodology](https://artificialanalysis.ai/methodology/coding-agents-benchmarking) | Comparable coding-agent trial concepts |
| [OpenCode router design](https://github.com/s-berdia/Opencode_router) | Routing-policy design influence only |
| [Switchback design](https://github.com/Harville-Labs/switchback) | Model-selection design influence only |
| [OpenCode v2.6.3 ACP `config-option.ts`](https://github.com/anomalyco/opencode/blob/v2.6.3/packages/cli/src/acp/config-option.ts) | ACP config-option design influence only |
| [oz-acp `config-options.ts`](https://github.com/tariqwest/oz-acp/blob/main/src/config-options.ts) | ACP effort-option design influence only |
| [OpenCode v2.6.3 agents documentation](https://github.com/anomalyco/opencode/blob/v2.6.3/services/site/src/docs/content/agents.mdx) | Agent mode and permission-rule design influence only |

No data or code is copied from those projects.

## Limitations

| Limitation | Meaning |
| --- | --- |
| Offline only | Prepare pinned exports and sidecars elsewhere; this CLI never downloads them |
| No entitlement activation | Catalog selection and ranking are not entitlement and trigger no provider activation; local config writes require explicit opt-in `setup apply` or `team run` |
| Evidence bound | Ranking cannot verify access, measure quality, or fill missing evidence |
| Alias conservative | Auto, free-router, dynamic, and latest aliases are blocked because evidence cannot transfer safely |
| Additive Perkules import | An empty Perkules response never removes bundled perk rows |
| Public fields only | Login posture, membership data, redemption codes, transcripts, captures, and unrelated fields are discarded |
| Synthetic demo | `examples/` data is demonstrative and not a live catalog |
