# Antigravity, OpenCode, and Cloudflare Integration

Codysseus runs across desktop and CLI coding agents without vendor lock-in. Antigravity, OpenCode, and Claude share the same `AGENTS.md` contract, portable `SKILL.md` workflows, GitHub review gates, and Cloudflare deploy pipelines.

```mermaid
flowchart LR
  R[Shared AGENTS.md + plugin/skills] --> AGY[Antigravity<br/>generative_ui + invoke_subagent]
  R --> OC[OpenCode<br/>AGENTS.md + open-weight models]
  R --> CL[Claude Code<br/>codysseus@codysseus]
  AGY --> GH[GitHub PR + CI + pinned SHA merge]
  OC --> GH
  CL --> GH
  GH --> CF[Cloudflare Workers / Pages / Workers AI]
```

## Antigravity native adapter

Antigravity discovers workspace instructions from `AGENTS.md` and loads Codysseus skills natively when linked or installed into `.agents/skills/` or user plugin directories.

| Codysseus skill | Antigravity native primitive | How it runs |
|---|---|---|
| `plan` | `generative_ui`, `ask_question`, `invoke_subagent` / `/swarm` | Renders interactive HTML/3D dependency graphs, probability gauges, and charts before launching isolated worktree subagents |
| `merge` | `invoke_subagent`, `run_command` (`gh`, `git`) | Runs one fresh independent reviewer subagent across frontier or open-weight models, checks corrections, posts `Review: MERGE at <sha>`, and squash-merges at the pinned SHA |
| `equip` | `list_plugin_accounts`, `search_marketplace` | Audits installed plugins and MCP servers, favors on-demand loading, and treats open-source plugins equally |
| `find-plugin` | `search_marketplace`, `search_web` | Searches Antigravity marketplace, open-source skill repos, MCP registries, OpenCode, and Claude catalogs equally |
| `plain-voice` | Direct text transform | Applies visual-first layout, minimal prose, zero em dashes, and source/date grounding |
| `visibility` | `run_command` (`gh`, `git`, `curl`) | Audits org/user repository visibility, Pages privacy, commit emails, and secret scanning |

### Setup in Antigravity

| Scope | Command or path |
|---|---|
| Workspace skills | Symlink or copy `plugin/skills/*` into `.agents/skills/` (or reference `plugin/skills/*/SKILL.md`) |
| Workspace rules | Keep root `AGENTS.md` in sync with visual-first and model-neutral rules |
| Multi-model routing | Route lightweight surveys to fast models (`flash` / open-weight) and complex audits to independent frontier or open-weight peers |
| Safety guard template | Install [hooks.json](hooks.json) and [safety_guard.py](scripts/safety_guard.py); file tools check only file path arguments (never edit/write content bodies) so code referencing config or key identifiers edits without false blocks |

## OpenCode integration

OpenCode reads root `AGENTS.md` natively for project instructions and supports portable `.agents/skills/` and `.claude/skills/` skill folders.

| Feature | Configuration |
|---|---|
| Rules | `AGENTS.md` at repository root |
| Skills | Share `plugin/skills/*/SKILL.md` via `.agents/skills/` or user skills directory |
| Model providers | Configure Gemini, Claude, Ollama Cloud, OpenRouter, or Hugging Face endpoints cleanly |
| Safety | Never push to `main`, never force-push, never commit secrets; always open PRs as drafts (`gh pr create --draft` or REST `-F draft=true`) and verify single-file tests before marking ready |

## Cloudflare integration

Codysseus deploys web apps, visual plans, and serverless workers to Cloudflare using `wrangler`, the `cf` CLI, or Cloudflare MCP tools.

| Workload | Tool | Rule |
|---|---|---|
| Visual plans & previews | `wrangler pages deploy` / Cloudflare Pages | Deploy static HTML/3D/SVG dashboards on branch or merge for shareable review links |
| Workers & APIs | `wrangler deploy` / `cf deploy` | Keep secrets in `wrangler secret` or CI secrets, never in committed config files |
| Open-weight inference | Workers AI | Use free-tier or zero-overage quotas as first-class peers alongside Gemini, Claude, Ollama Cloud, OpenRouter, and Hugging Face |
| Static quality sites | GitHub Pages or Cloudflare Pages | Enforce `tests/privacy.mjs` before upload so local paths, emails, and private metrics never publish |

## Compute failover

| Scope | Path | Rule |
|---|---|---|
| CI and credits | Git Crafter `ci-overflow.yml` and Compute Crafter `Auto-failover` | Switch automatically across free pools and subsidized credits under `$0` hard stops; never use pay-per-credit billing |
