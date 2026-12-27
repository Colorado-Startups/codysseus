# Threat Model

## Scope

Codysseus (`Colorado-Startups/codysseus`, `Apache-2.0`) provides offline catalog preview, evidence-bound model ranking, opt-in local config writes for OpenCode Desktop and Devin ACP, a fail-closed plugin (`adapters/devin-acp/index.js`), an ephemeral loopback Team authorization gate (`createTeamGate`), and a read-only preflight `doctor`.

This document maps trust boundaries and code-level mitigations. For vulnerability reporting and disclosure steps, see [SECURITY.md](SECURITY.md).

## Trust Boundaries

```mermaid
flowchart LR
  I["Pinned exports and sidecars (src/catalog.ts, src/rank.ts)"] --> V["SHA-256 pins and schema checks (adapters/public.ts, adapters/ranking.ts)"]
  V --> C["Aggregate-only CLI output (src/cli.ts)"]
  C --> T["0700/0600 transaction writer (src/sandbox.ts, src/transaction.ts)"]
  T --> P["Fail-closed plugin (adapters/devin-acp/index.js)"]
  P -->|"Mutual HMAC-SHA256 on 127.0.0.1"| G["Loopback team gate (src/team.ts)"]
  G --> D["Zero-cost runner and finally rollback (src/team-run.ts)"]
```

## Assets, Threats, and Mitigations

| Threat | Mitigation and Grounded Symbols |
| --- | --- |
| Tampered upstream export data | `PYLON_PIN` and `PERKS_PIN` (`adapters/public.ts`) pin upstream commits and SHA-256 digests, and `PERKULES_CONTRACT_PIN` pins upstream commit and contract path; `assembleCatalog` and `assembleCatalogDetailed` (`src/catalog.ts`) extract allowlisted fields only and discard unrelated data. |
| Unpriced, stale, expired, or alias-drifting models entering picks | `parseRanking` (`adapters/ranking.ts`) and `rank` (`src/rank.ts`) block nonzero, uncertain, or conflicting prices, future or expired timestamps, missing policy checks, and `auto`, `free-router`, or `latest` aliases. `--public-cleared` is a per-run attestation and is never saved. |
| Symlink traversal, hardlink tampering, world-readable dirs, or partial writes | `src/transaction.ts` (`validateRoot`, `stripTrailingDirSyntax`) rejects symlinks, non-directories, root, home, foreign ownership, and any group/other permission bits (`0o077`). `readState` opens with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK` and requires `nlink === 1`. `stage` writes `0600` temp files with `O_CREAT | O_EXCL | O_NOFOLLOW`, `fchmodSync`, and `fsyncSync` under `.codysseus.lock`, committing atomically with receipt-bound one-step rollback. |
| Accidental writes to global AI app settings | `src/sandbox.ts` (`isGlobalSettingsPath`, `isUnsafeAcpGlobalPath`, `validateWorkspaceScope`, `validateAcpDirScope`, `validateAcpWorkspacesScope`) guards global configuration paths for 23 AI app families and rejects `OVERRIDE_FILES` (`opencode.json`, `opencode.jsonc`, `.opencode`) and `DESKTOP_ENV_OVERRIDES`. |
| Plugin tampering or wrong-client/wrong-workspace launches | `verifyPluginDigest` (`src/sandbox.ts`) verifies `adapters/devin-acp/index.js` against `PLUGIN_DIGEST`. The plugin requires `VERIFIED_VERSIONS` (`2.6.3`, `2.6.6`, `2.6.7`), exact `CODYSSEUS_CLIENT` match (`opencode-desktop` or `devin-acp`), and exact `options.workspace` or `options.workspaces` membership (`validWorkspaces`); mismatches fail closed by removing all models and throwing in the `model.request` hook. |
| Loopback gate spoofing or unauthorized specialist handoffs | `createTeamGate` (`src/team.ts`) binds `127.0.0.1` and pairs with `adapters/devin-acp/index.js` using mutual HMAC-SHA256 (`codysseus-team-req-v1` and `codysseus-team-res-v1`), 16-byte random nonces, `timingSafeEqual` (`validHmac`), and a per-run 64-hex `CODYSSEUS_TEAM_TOKEN` passed only via child env (never written to `opencode.json`, receipts, or logs). Request body size is capped at `MAX_GATE_BODY_BYTES` (`4096`). |
| Billable API spend, shell injection, or runaway child processes during `team run` | `runTeamDriver` (`src/team-run.ts`) requires finite numeric `step_finish.cost === 0`; any nonzero, null, or missing cost immediately calls `gate.disarm()`, invokes process-group `killChild`, and exits `stopped` (`nonzero-cost`). `parseCommandArgs` rejects unquoted shell metacharacters (`spawn` uses `shell: false`), and `buildTestEnv` strips `OPENCODE_*` and `CODYSSEUS_*` from test env. Output is bounded (`MAX_TEST_OUTPUT_BYTES` `65_536`, `MAX_LINE_BYTES` `1_048_576`, `MAX_TEXT_BYTES` `131_072`, `MAX_PROMPT_BYTES` `65_536`). `rollbackTeamWorkspace` always runs inside `finally`. |
| Untrusted generated code, billing drift, or auto-attested evidence in `trial` | `runRoleTrials` (`src/trials/runner.ts`) reuses `resolveOpenCodeBinary`, `parseOpenCodeEventLine`, and `killProcessTree` (`src/team-run.ts`) to abort immediately on any nonzero or missing `step_finish.cost`, skips writing `--out` on abort, rejects symlinks and guarded global paths, writes atomic `0600` evidence with `checks: {}` (never auto-setting attestation checks), and keeps stdout aggregate-only. `src/trials/suite.ts` grades `coder` functions in isolated `node --permission` child processes with `vm` timeouts, pre-captured JSON helpers, no input mutation, and nonce-checked verdicts. |
| Unsafe writes, symlink traversal, or unvalidated snapshots in `observe` | `buildObservedSnapshotDetailed` (`src/observe.ts`) strictly filters local exports and isolated `opencode models --standalone` dumps (`OPENCODE_DISABLE_MODELS_FETCH=true`, stripped config env) against `inventory.json`, deduplicates deterministically, and validates through `parseAcp`. `writeObservedSnapshotAtomic0600` rejects symlinks (target, parent, and ancestors), hardlinks, global AI settings dirs, and parent modes looser than `0700`, writing atomically with mode `0600` while keeping stdout aggregate-only. |
| Correlated reviewer families, unvalidated rosters, or unsafe roster writes in `team roster` | `parseFamilyMetadata` and `planTeamRoster` (`src/team-roster.ts`) require explicit `{ version: 1, models: [{ id, family, pool }] }` metadata (never guessing families), enforce top-5 qualification and exact `(version, effort)` joins, require case-insensitive cross-family reviewer disjointness (failing closed with `no-disjoint-reviewer`), and validate via `parseTeamRoster` and `createTeam`. `writeTeamRosterAtomic0600` enforces symlink, hardlink, global settings, and `0700` parent checks with atomic `0600` writes. |
| Sensitive data leakage in CLI output | Real-input `setup`, `team run`, `team roster` (`src/team-roster.ts`), `doctor` (`src/doctor.ts`), and `observe` (`src/observe.ts`) emit aggregate-only text and `--json` output, omitting model IDs, provider names, versions, families, pools, prompts, test commands, env values, and paths. |
| Prose and formatting drift in tracked files | `tools/check-dashes.mjs` (`npm run check:dashes`) runs in CI to fail on Unicode em dashes and spaced en dashes across tracked text files. |

## Residual Risks

- An abrupt `SIGKILL` mid-commit can leave `.codysseus.lock` in place and fail closed until manually removed after inspecting the target directory.
- Headless loopback protocol probes verify plugin gating and team handoffs, not native desktop UI pickers, favorites, or upgrade behavior.
- Evidence policy checks (`entitlement`, `costCoverage`, `hardStop`, `region`, `retention`, `training`, `tools`, `context`) depend on accurate local attestation by the operator.
- A same-UID local OS compromise can inspect child process environments or modify files outside a locked transaction window.
