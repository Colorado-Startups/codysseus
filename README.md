<p align="center">
  <a href="https://soulcraft.computer/">
    <img src="docs/codysseus-banner.png" alt="Tekton (SoulCraft Building) Banner" width="100%">
  </a>
</p>

# Tekton (SoulCraft Building)

> Multi-app agent relay gate for [**SoulCraft**](https://soulcraft.computer/): rules, progressive skills, and open-weight routing (`Thinking Machines Inkling / Tinker`, `Ai2 OLMo 3.1 / SERA`, `Google Gemma 4`) across six desktop coding apps (`Apache-2.0`).

| Building | Public Repo | Role in SoulCraft |
|---|---|---|
| **Tekton** *(this)* | `SoulCraft-Org/tekton` | 6-app peer dispatch, local open-weight routing, and guardrails |
| **Bastion** | [SoulCraft-Org/bastion](https://github.com/SoulCraft-Org/bastion) | GitHub CI standard, Quality/Speed/Consumption scorecards, and SHA merges |
| **Lighthouse** | [SoulCraft-Org/lighthouse](https://github.com/SoulCraft-Org/lighthouse) | Web UX budget, Astro/Starlight starters, Playwright checks, and 3D kits |
| **Pylon** | [SoulCraft-Org/pylon](https://github.com/SoulCraft-Org/pylon) | Open-weight compute catalog and `$0` overage spend stops |
| **Spire** | [SoulCraft-Org/spire](https://github.com/SoulCraft-Org/spire) | Cloudflare Workers, Pages, D1, and R2 edge reactor |
| **Aurelius** | [SoulCraft-Org/aurelius](https://github.com/SoulCraft-Org/aurelius) | Guided advisor and upcoming orchestrator harness |

<p align="center">
  <a href="https://soulcraft.computer/"><img src="https://img.shields.io/badge/Game-SoulCraft-0D1330?style=for-the-badge" alt="SoulCraft"></a>
  <a href="https://soulcraft-org.github.io/codysseus/"><img src="https://img.shields.io/badge/Live_Score-100%2F100-52D18C?style=for-the-badge" alt="Live Score 100 of 100"></a>
  <a href="https://github.com/orgs/SoulCraft-Org/projects/12"><img src="https://img.shields.io/badge/Roadmap-Project_%2312-2E8B57?style=for-the-badge" alt="Project 12 Roadmap"></a>
  <a href="#quality-time-and-cost-per-task-scorecard"><img src="https://img.shields.io/badge/Plugin_Lift-+52_pts_(63%25)-C42429?style=for-the-badge" alt="Plugin Lift +52 pts"></a>
  <a href="#desktop-coding-apps"><img src="https://img.shields.io/badge/Desktop_Apps-6_Peers-1E1820?style=for-the-badge" alt="6 Desktop Apps"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-4A3724?style=for-the-badge" alt="Apache 2.0 License"></a>
</p>

<p align="center">
  <img src="docs/codysseus-workflow.svg" alt="Tekton 6-Stage Autonomous Build Loop" width="100%">
</p>

**Grand Objective:** Increase **Code & Build Quality**, accelerate **Build Speed**, and cut **Cost per Task** (flat subscriptions + `$0` overage open-weight routing) across **Antigravity, OpenCode, Ollama, Zed, Goose, and Claude Desktop**. Every template, Quality page, Process map, and plugin skill exists to drive these three outcomes:

| Pillar | What Increases / Improves | Measured Proof |
|---|---|---|
| 🏆 **Code & Build Quality ⬆️** | Fewer bugs, enforced secret/merge guards, cross-client parity | **`99/100`** live Quality (`100%` agnostic AI review, `100` Visibility); **`+52 pts`** plugin lift (`63%` pass) |
| ⚡ **Build Speed ⬆️** | Faster PR lead times, first green builds, instant progressive skills | **`100/100`** live Speed (`100%` Browser MCP across 5 desktop apps; `100%` skills `<= 50`w) |
| 🪙 **Cost per Task ⬇️** | Compact context tokens, flat subscriptions, `$0` overage routing | **`100/100`** live Consumption (`3,782` rules tok; `0` sync drift; `100%` PR attribution; `$0` overage) |

<p align="center">
  <img src="docs/codysseus-scorecard.svg" alt="Quality, Time, and Cost per Task Scorecard" width="100%">
</p>

<p align="center">
  <img src="docs/codysseus-live-score.svg" alt="Tekton v2.0.0 Live Telemetry Scorecard (100/100, read 2026-11-29)" width="100%">
</p>

## ⚔️ Ownership & Ecosystem Boundaries

| Layer | Repository | Owns |
|---|---|---|
| 🛡️ **Desktop Coding Apps (Tekton)** | `SoulCraft-Org/tekton` (this) | Rules (`AGENTS.md`), progressive `SKILL.md` packs, MCP/guardrails, Quality / Time / Cost telemetry |
| 🧱 **GitHub Platform (Bastion)** | [SoulCraft-Org/bastion](https://github.com/SoulCraft-Org/bastion) | GitHub repo, user account, org, enterprise settings, CI gates, security, visibility |
| 🔋 **Open-Weight Compute (Pylon)** | [SoulCraft-Org/pylon](https://github.com/SoulCraft-Org/pylon) | Open-weight provider setup, free credits, flat plans, `$0` spend stops |
| 🗼 **Web & 3D Media (Lighthouse)** | [SoulCraft-Org/lighthouse](https://github.com/SoulCraft-Org/lighthouse) | Website UX gates, Starlight/Astro starters, Playwright checks, and 3D kits |
| ☁️ **Cloudflare Edge (Spire)** | [SoulCraft-Org/spire](https://github.com/SoulCraft-Org/spire) | Workers, Pages, D1, R2, and KV guardrails and `$0` cap verification |

| 👤 Who | ⚡ Action |
|---|---|
| **You** | Set objective & vision; approve only vision, billing, irreversible deletes/visibility, or forced sign-ins |
| **Agent** | Visual plans, issues, isolated worktrees, tests, independent frontier/open-weight reviews, pinned-SHA merges, deploys |

## Desktop Coding Apps

| Client | Adapter / Config | Interactive / Telemetry Surface |
|---|---|---|
| 🚀 **Antigravity** | [adapters/antigravity/README.md](adapters/antigravity/README.md) · `.agents/skills/` | `generative_ui` 3D/HTML/SVG + transcripts |
| ⚡ **OpenCode** | Root `AGENTS.md` · `.agents/skills/` | `opencode.db` SQLite + `/stats` |
| ⚙️ **Zed** | `.rules` / `AGENTS.md` · `context_servers` | `db.sqlite` + slash prompts |
| 🪶 **Goose** | `.goosehints` · MCP extensions & recipes | `sessions.db` + OTEL telemetry |
| 🦙 **Ollama** | Desktop app · `localhost:11434` | `/api/chat` ns timings + Cloud `/api/usage` |
| 🏛️ **Claude Desktop** | `templates/claude/.claude` · [browser-mcp.md](templates/claude/guides/browser-mcp.md) | [pages.html](templates/claude/code-project/pages.html) + `~/.claude/projects/*.jsonl` |

<p align="center">
  <a href="https://codysseus.dev">codysseus.dev</a> ·
  <a href="https://codysseus.app">codysseus.app (3D Command Center)</a> ·
  <a href="https://soulcraft-org.github.io/codysseus/">Live Quality &amp; Process Pages</a> ·
  <a href="SCORECARD.md">Full Scorecard</a> ·
  <a href="DESIGN.md">DESIGN.md (CSS &amp; Visual Contract)</a> ·
  Mascot: <a href="plugin/assets/codysseus-icon.png">codysseus-icon.png</a>
</p>

## Quality, Time, and Cost per Task Scorecard

Calibrated on Artificial Analysis Coding Agent Index v2.1 (read `2026-11-28`):

| Axis | Tracked Metrics & Goals | Baselines (Artificial Analysis v2.1, `2026-11-28`) |
|---|---|---|
| 🏆 **Quality** | `pr_merge_share` (`90%`), `first_push_green` (`90%`), `escaped_bugs` (`0.5`), `waste_share` (`10%`) | Gemini 4 Neon `59`, Fable 5.2 `58`, Kimi K3.1 Pro `49`, Mistral Large 4 `41`, GLM-5.3 `40` |
| ⚡ **Time** | `lead_time.hours` (`24h`), `hours_session_to_pr` (`2h`) | Gemini 4 Neon `30.5m`, Kimi K3.1 Pro `41.8m`, Mistral Large 4 `49.0m`, GLM-5.3 `52.8m`, Fable 5.2 `53.3m` |
| 🪙 **Cost** | `cost_per_merged_pr_usd` (`$10`), `tokens_per_merged_pr` (`2M`), `$0` open-weight lanes | Mistral Large 4 `$1.34`, Kimi K3.1 Pro `$2.94`, GLM-5.3 `$5.41`, Gemini 4 Neon `$6.86`, Fable 5.2 `$15.47` |

| 📈 Metric | 🧩 With Plugin | ⬜ Without | 🚀 Lift | 🪙 Always-On Tokens |
|---|---|---|---|---|
| **Graded tasks passed** | **63%** | 11% | **+52 points**, ± 12 at 95% | 404 |

[Scorecard](SCORECARD.md): 18 tasks across 3 models (`2026-11-15`; `plan` & `visibility` updated `2026-11-19` at 0.4.1 under prior name Claudius).

| [Best practices tab](https://soulcraft-org.github.io/codysseus/#practices): 11 of 11 at goal | [Publish map](https://soulcraft-org.github.io/codysseus/process.html#map-publish): 6 of 6 steps |
|---|---|
| ![Best practices tab: quality, speed and consumption all 100](docs/best-practices-tab.jpg) | ![Publish map: Write, Trim, Test, Measure, Validate, Clear, all at goal](docs/publish-map.jpg) |

Live page proof, `2026-11-15`, commit `116d655`. Independent open-source project by [SoulCraft-Org](https://github.com/SoulCraft-Org) (transferred from Colorado Startups on `2026-11-28`); not affiliated with Anthropic, Google, or any model vendor.

## 🚀 Quickstart: Free CLI, 1-Click Cloud Deploy, or SoulCraft Game

| Option | For | Command or Link |
|---|---|---|
| **Local Desktop Setup (Free)** | Wire shared skills + loopback Browser MCP across 6 desktop apps (macOS, Windows, Linux) | `node tools/install.mjs --with-browser-mcp --dry-run` then `node tools/install.mjs --with-browser-mcp` |
| **Own Cloud Dashboard (Free)** | Fork & deploy [`site/`](site/wrangler.jsonc) onto your own Cloudflare Worker | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/SoulCraft-Org/tekton/tree/main/site) |
| **SoulCraft Game (`$99` Installer)** | Local 3D RTS command center & offline Node 26 macOS `.pkg` ([soulcraft.computer/shop](https://soulcraft.computer/shop/)) | Powers the full SoulCraft fleet across Tekton, Bastion, Lighthouse, Pylon, and Spire |

### Repo Quality Pack Setup

`../codysseus` and `../git-crafter` sit beside your repo:

| # | Step | Target |
|---|---|---|
| `1` | Adopt **Git Crafter** CI, open-repo files, and `AGENTS.md` | [Git Crafter quickstart](https://github.com/SoulCraft-Org/git-crafter#quickstart-3-steps) |
| `2` | Connect client adapter (`adapters/antigravity/`, OpenCode `AGENTS.md`, or `templates/claude/`) | [adapters/antigravity/README.md](adapters/antigravity/README.md) |
| `3` | Pin latest Codysseus release SHA in `quality/config.json` & collect | [the one local command](#the-one-local-command) |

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

## 🧩 Repository Layout & Skills

| Path | Role | Details |
|---|---|---|
| `plugin/` | Skill pack (`plan`, `merge`, `equip`, `find-plugin`, `plain-voice`, `visibility`) | [plugin/README.md](plugin/README.md) · Hero icon [codysseus-icon.png](plugin/assets/codysseus-icon.png) |
| `adapters/antigravity/` | Native Antigravity, OpenCode, and Cloudflare guide | [adapters/antigravity/README.md](adapters/antigravity/README.md) |
| `docs/` | 3D interactive Command Center, hero banner, SVGs, social preview | [docs/command-center.html](docs/command-center.html) |
| `templates/claude/` | [pages.html](templates/claude/code-project/pages.html), [browser-mcp.md](templates/claude/guides/browser-mcp.md), root parity | [tests/templates.test.mjs](tests/templates.test.mjs) |
| `pack.json`, `targets/`, `ideals/`, `maps/` | 21 current Quality tabs & 17 Process maps (pinned `5f70d6f` Git Crafter engine) | [maps/README.md](maps/README.md) |
| `quality/` & `tests/` | Public Pages build (`quality/public.mjs`), privacy gate (`tests/privacy.mjs`) | [NOTICE](NOTICE) · [TRADEMARKS.md](TRADEMARKS.md) |

## The One Local Command

| Command / Gate | Purpose | Uploaded |
|---|---|---|
| `node <git-crafter>/quality/collect.mjs --config quality/config.json --local` | Writes `quality/data/local.json` & `quality/history/` (`tokens.plan_used` via optional `plan-usage.json`) | Never |
| [tests/privacy.mjs](tests/privacy.mjs) | Blocks `mode != ci`, local-only IDs, `/Users/` paths, emails, or `PRIVACY_NAMES` hits in `quality/public/dist` | CI / Pages |

| Process map | Public steps | Why |
| --- | --- | --- |
| Guard | `change` | remaining steps read local-only metrics |
| Decide | none | all 5 steps read local-only metrics |
| Equip | none | all 6 steps read local-only metrics |
| Publish | all 6 | every step reads committed repo files |
| Visibility | all 5 | reads GitHub (2 need admin-read token) |
| Project | all 6 | reads repo files or merged pull requests |
| Ship | `ready`, `check` | remaining 4 steps read local-only metrics |
| Environment | `say` | remaining 4 steps read local-only metrics |
| Remember | `say`, `schedule` | remaining 3 steps read local-only metrics |
| Setup / Memory / Local thread / Connectors / Notifications / Library / Newer features / Allow cards / Projects list | none | all steps read local-only metrics |
| Schedule | `threads`, `pr-auto-fix` | remaining 4 lanes read local-only metrics |
| Context / Setup check / Scheduled task / Plugins / Skills / Subagents / Hooks / Brief / Runtime | partial | remaining steps read local-only metrics |
| Pull request flow | all 6 | every step reads GitHub |

Measured `2026-11-26` via `node quality/public.mjs` (see [maps/README.md](maps/README.md) and `targets/`).
