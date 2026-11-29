# Codysseus

The desktop coding app pack for **Antigravity, OpenCode, Ollama, Zed, Goose, and Claude Desktop**. Codysseus treats frontier models (Gemini, Claude) and open-weight models (Ollama Cloud, OpenRouter, Hugging Face, Workers AI) as equal peers and measures outcomes on **Quality**, **Time per Task**, and **Cost per Task**.

```mermaid
flowchart LR
  C["Desktop Apps: Antigravity · OpenCode · Ollama · Zed · Goose · Claude Desktop"] --> P["Codysseus (this): rules, visual plans, Quality/Time/Cost telemetry"]
  G["Git Crafter: GitHub repo, user, org, enterprise & CI"] --> P
  O["Compute Crafter: Open-weight models & free tiers"] --> P
  F["Cloudflare Crafter (planned): Workers & Pages scorecards"] -.-> P
```

## Ecosystem Boundaries

| Layer | Repository | Owns |
|---|---|---|
| **Desktop Coding Apps** | `SoulCraft-Org/codysseus` (this) | Rules (`AGENTS.md`), progressive `SKILL.md` workflows, MCP/guardrails, Quality/Time/Cost per task telemetry |
| **GitHub Platform** | [SoulCraft-Org/git-crafter](https://github.com/SoulCraft-Org/git-crafter) | GitHub repo, user account, org, enterprise settings, CI gates, security, visibility |
| **Open-Weight Compute** | [SoulCraft-Org/compute-crafter](https://github.com/SoulCraft-Org/compute-crafter) | Open-weight provider setup, free credits, flat plans, `$0` spend stops |
| **Cloudflare *(planned)*** | `cloudflare-crafter` *(planned)* | Cloudflare Workers, Pages, D1, R2, and KV Quality, Speed, Consumption pages and process maps |

| Who | Does |
|---|---|
| You | Give the objective and vision. Answer only vision, billing, irreversible deletes/visibility changes, or platform-forced sign-in/CAPTCHA steps |
| Agent | Everything else: visual plans, issues, isolated worktrees, tests, independent frontier/open-weight reviews, pinned-SHA merges, deploys, and Quality fixes |

Every rule here removes human bottlenecks. A gate that waits for a person, vendor lock-in, or prose where a visual works better is a defect to fix.

Organization: [SoulCraft-Org](https://github.com/SoulCraft-Org) · Mascot icon: [plugin/assets/claudius-icon.png](plugin/assets/claudius-icon.png)

[Live Quality and Process pages](https://soulcraft-org.github.io/codysseus/)

## Quality, Time, and Cost per Task Scorecard

Calibrated around the three Artificial Analysis Coding Agent Index v2.1 categories (chart read `2026-11-28`):

| Category | Codysseus Tracked Metrics & Goals | Reference Baselines (Artificial Analysis v2.1, `2026-11-28`) |
|---|---|---|
| **Quality of Task** | `claude.pr_merge_share` (`90%`), `claude.first_push_green_share` (`90%`), `claude.escaped_bugs_per_10_prs` (`0.5`), `tokens.waste_share` (`10%`) | Antigravity CLI Gemini 4 Neon `59`, Claude Code Fable 5.2 `58`, Kimi K3.1 Pro `49`, Mistral Large 4 `41`, OpenCode GLM-5.3 `40` |
| **Time per Task** | `lead_time.hours` (`24h` end-to-end), `claude.hours_session_to_pr` (`2h`) | Gemini 4 Neon `30.5m`, Kimi K3.1 Pro `41.8m`, Mistral Large 4 `49.0m`, GLM-5.3 `52.8m`, Fable 5.2 `53.3m` |
| **Cost per Task** | `claude.cost_per_merged_pr_usd` (`$10` USD), `claude.tokens_per_merged_pr` (`2M`), `$0` overage via free open-weight lanes | Mistral Large 4 `$1.34`, Kimi K3.1 Pro `$2.94`, GLM-5.3 `$5.41`, Gemini 4 Neon `$6.86`, Fable 5.2 `$15.47` |

| Metric | With plugin | Without | Lift | Always-on tokens |
|---|---|---|---|---|
| Graded tasks passed | **63%** | 11% | **+52 points**, ± 12 at 95% | 404 |

[Scorecard](SCORECARD.md): baseline measured on 18 tasks across three models on 2026-11-15 (`plan` and `visibility` measured 2026-11-19 at plugin 0.4.1 under previous name Claudius).

| [Best practices tab](https://soulcraft-org.github.io/codysseus/#practices): 11 of 11 at goal | [Publish map](https://soulcraft-org.github.io/codysseus/process.html#map-publish): 6 of 6 steps |
|---|---|
| ![Best practices tab: quality, speed and consumption all 100](docs/best-practices-tab.jpg) | ![Publish map: Write, Trim, Test, Measure, Validate, Clear, all at goal](docs/publish-map.jpg) |

Live page, 2026-11-15, commit 116d655.

Codysseus is an independent open-source project by SoulCraft (transferred from Colorado Startups on `2026-11-28`) and is not affiliated with Anthropic, Google, or any model vendor.

## Quickstart: 3 steps

`../codysseus` and `../git-crafter` are clones beside your repo.

| # | Do | Where |
|---|---|---|
| 1 | Adopt Git Crafter: CI, open-repo files, and `AGENTS.md` | Git Crafter's [quickstart](https://github.com/SoulCraft-Org/git-crafter#quickstart-3-steps) |
| 2 | Connect your client adapter (`adapters/antigravity/README.md`, OpenCode `AGENTS.md`, or `templates/claude/.claude`) | [adapters/antigravity/README.md](adapters/antigravity/README.md) |
| 3 | Pin the latest Codysseus release into `quality/config.json` and run a local collect ([the command](#the-one-local-command)) | your repo's root |

```bash
U=https://github.com/SoulCraft-Org/codysseus
TAG=$(git ls-remote --tags --refs --sort=-v:refname $U 'v*' | head -1 | cut -d/ -f3)
SHA=$(git ls-remote $U "refs/tags/$TAG" "refs/tags/$TAG^{}" | tail -1 | cut -f1)
curl -fsS https://raw.githubusercontent.com/SoulCraft-Org/codysseus/$SHA/pack.json -o /tmp/pack.json
node -e '
const fs = require("fs"), c = JSON.parse(fs.readFileSync("quality/config.json"));
const ids = JSON.parse(fs.readFileSync("/tmp/pack.json")).tabs.map((t) => (Array.isArray(t) ? t[0] : t.id ?? t));
const own = "SoulCraft-Org/codysseus@";
c.packs = [...(c.packs ?? []).filter((p) => !String(p).startsWith(own)), own + process.argv[1]];
if (Array.isArray(c.tabs)) c.tabs = [...new Set([...c.tabs, ...ids])];
fs.writeFileSync("quality/config.json", JSON.stringify(c, null, 2) + "\n");' $SHA
P=.code-os-packs/SoulCraft-Org/codysseus
[ -d $P ] || git clone -q $U $P
git -C $P fetch -q --tags && git -C $P checkout -q $SHA
for l in .code-os-packs/ quality/data/ quality/history/; do grep -qxF $l .gitignore 2>/dev/null || echo $l >> .gitignore; done
node ../git-crafter/quality/collect.mjs --config quality/config.json --local
```

Optional additions:

| Add | Do |
|---|---|
| Process maps | Add `{ "use": "<id>" }` to your Process config's `maps` for each map in [`maps/`](maps/). See [`quality/process/config.json`](quality/process/config.json) and [maps/README.md](maps/README.md) |
| Page maps | Add the fifteen page maps plus `brief` and `runtime` (`{ "use": "<id>" }` each): [maps/README.md](maps/README.md#page-maps-one-per-page) |
| Antigravity / OpenCode / Cloudflare | See [adapters/antigravity/README.md](adapters/antigravity/README.md) for skill discovery, `generative_ui` visuals, multi-model subagents, and `wrangler` deploys |

## Build an app

```mermaid
flowchart LR
  O[Outline] --> Q[Up to 4 vision questions] --> A[Visual Plan: 3D/HTML/SVG/Mermaid] --> OK[Go]
  OK --> S[Parallel workers per step] --> PR[PR in one push] --> R[Independent review and merge] --> L[Live]
  R -. BLOCK .-> S
```

| Owner | Agent |
|---|---|
| Outlines the product and answers up to 4 vision questions. May veto the plan, never required to babysit engineering details | The rest, via the Codysseus `plan` skill ([plugin/](plugin/README.md)): visual plan, issues, parallel worktrees, independent review, pinned merge, deploy |

## What it is

| Part | Is |
| --- | --- |
| Adapters | `adapters/antigravity/`: native integration guide for Antigravity, OpenCode, and Cloudflare Workers/Pages |
| Plugin | `plugin/`: the `codysseus` portable skill pack (`plan`, `merge`, `equip`, `find-plugin`, `plain-voice`, `visibility`). Marketplace: `SoulCraft-Org/codysseus`, plugin `codysseus@codysseus` |
| Templates | `templates/claude/`: optional client settings and templates. This repo verifies root parity via `tests/templates.test.mjs` |
| Pack | 33 Quality tabs, Process maps (`guard`, `decide`, `equip`, `publish`, `visibility`, `project`, `ship`, `environment`, `remember`, `setup`, `memory`, `schedule`, 15 page maps, `brief`, `runtime`) |
| Engine | Git Crafter `actions/pages` and CI standard, pinned by full commit SHA. No engine code lives here |
| Public pages | Built in CI from `quality/public/`. Only GitHub and committed repo metrics publish; all local transcript metrics drop before upload (`tests/privacy.mjs`) |
| Licence | Apache-2.0. Moved-file attribution: [NOTICE](NOTICE). Trademarks: [TRADEMARKS.md](TRADEMARKS.md) |

## Layout

| Path | Holds |
| --- | --- |
| `adapters/antigravity/` | Native Antigravity, OpenCode, and Cloudflare adapter docs |
| `plugin/` | Portable `codysseus` plugin skills, evals, and manifest |
| `templates/claude/` | Client templates; `AGENTS.md`, `CLAUDE.md`, and `.claude/` at the root mirror what this repo runs |
| `pack.json` | The 33 tabs |
| `targets/`, `ideals/`, `maps/` | Metric definitions, ideal states, and Process maps |
| `collectors/<tab>/`, `fixtures/` | Collectors, tests, and synthetic test fixtures |
| `quality/process/config.json` | Process page config naming the pack's maps by `use` |
| `quality/public.mjs`, `quality/public-params.json` | Generates `quality/public/` for CI page builds with local-file metrics stripped |
| `tests/moved.json` | Origin map for files moved from Git Crafter |
| `tests/engine-tests.sh` | CI fidelity check and pack tests against the pinned Git Crafter engine |

## Add the pack

| Step | Do |
| --- | --- |
| 1 | Adopt Git Crafter: `templates/ci/README.md` |
| 2 | In `quality/config.json`, add `"packs": ["SoulCraft-Org/codysseus@<40-hex sha>"]` from the latest [release](https://github.com/SoulCraft-Org/codysseus/releases) |
| 3 | If `quality/config.json` lists `tabs`, include the pack tab ids from [`pack.json`](pack.json) |
| 4 | Pass that config to `actions/pages` as `quality-config` and reference it from `quality_config` in your Process config |
| 5 | `actions/pages` checks out the pack at that SHA and runs its collectors |
| 6 | For `--local` runs, clone the pack into `$CODE_OS_PACKS/SoulCraft-Org/codysseus` (default `.code-os-packs/`) |
| 7 | Move pins later with the `bump-pins` skill |

| Pin | Works |
| --- | --- |
| Git Crafter engine up to `d3c15df` (v4.6.4) | No. That engine still shipped these tabs internally |
| Git Crafter engine from `70ccd19` (v5.0.0) onward | Yes: collectors take helpers from `collectors/lib/engine.mjs`. This repo pins `6ad6259` (v7.2.0) |

## The one local command

| Command | Writes | Uploaded |
| --- | --- | --- |
| Optional plan-usage snapshot in `quality/data/plan-usage.json` (`{"read_at": "<ISO time>", "windows": [...]}`) | Plan windows read by `tokens.plan_used` | Never |
| `node <git-crafter>/quality/collect.mjs --config quality/config.json --local` | `quality/data/local.json` and `quality/history/`, both gitignored | Never |

## Privacy gate

| Check | Fails when |
| --- | --- |
| [tests/privacy.mjs](tests/privacy.mjs), on every page build | Run mode is not `ci`, or a local-only metric id, home path, email, or `PRIVACY_NAMES` entry appears in `latest.json` or `quality/public/dist` |
| Names | `PRIVACY_NAMES`, comma separated: repo Actions secret in CI or local env var. Skipped on fork PRs where secrets are absent |

| Process map | Public steps | Why |
| --- | --- | --- |
| Guard | `change` | its other three steps read local-only metrics |
| Decide | none, omitted publicly | all five steps read local-only metrics |
| Equip | none, omitted publicly | all six steps read local-only metrics |
| Publish | all six | every step reads committed repo files |
| Visibility | all five | reads GitHub (two need an admin-read token) |
| Project | all six | reads repo files or merged pull requests |
| Ship | `ready`, `check` | the other four steps read local-only metrics |
| Environment | `say` | the other four steps read local-only metrics |
| Remember | `say`, `schedule` | the other three steps read local-only metrics |
| Setup / Memory / Local thread / Connectors / Notifications / Library / Newer features / Allow cards / Projects list | none, omitted publicly | all steps read local-only metrics |
| Schedule | `threads`, `pr-auto-fix` | the other four lanes read local-only metrics |
| Context / Setup check / Scheduled task / Plugins / Skills / Subagents / Hooks / Brief / Runtime | partial public steps | remaining steps read local-only metrics |
| Pull request flow | all six | every step reads GitHub |

The table reflects `node quality/public.mjs` output (measured 2026-11-26): see [maps/README.md](maps/README.md) and `needs` in `targets/`.
