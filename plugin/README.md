<p align="center">
  <img src="assets/codysseus-icon.png" width="180" alt="Codysseus Hero Armor Champion">
</p>

# 🛡️ Codysseus by SoulCraft

**Outcome:** Codysseus turns AI coding desktop apps (Antigravity, OpenCode, Ollama, Zed, Goose, and Claude Desktop) into visual-first autonomous engineering workspaces, treating frontier models (Gemini, Claude) and open-weight models (Ollama Cloud, OpenRouter, Hugging Face, Workers AI) as equal first-class peers.

Codysseus keeps zero vendor lock-in: it works equally well with open-source plugins, MCP servers, local skill folders, and curated directories, loading capabilities progressively on demand.

| Skill | Use it when | Works with |
|---|---|---|
| `plan` | someone outlines a product, feature, or refactor | `generative_ui` HTML/3D/SVG, Cloudflare Pages, Mermaid, Artifacts, `gh`, `watch_workers.py` |
| `merge` | a pull request is open or a pasted diff needs review | Independent AI reviewers across frontier or open-weight models, `gh`, `git` |
| `equip` | sessions feel heavy or an agent workspace is being set up | Antigravity, OpenCode, Claude, MCP servers, open-source skill packs |
| `find-plugin` | someone asks whether a plugin, skill, or connector exists | Open-source registries, Antigravity marketplace, MCP, OpenCode, Claude catalogs equally |
| `plain-voice` | docs, READMEs, PR text, or emails are drafted or edited | Visual-first layout, zero em dashes, strict source/date grounding |
| `visibility` | auditing org/user repo visibility or retiring a repository | `gh`, `git`, `curl`, GitHub Pages, secret scanning |

| Client | Setup |
|---|---|
| Antigravity | Native adapter and workspace setup: [adapters/antigravity/README.md](../adapters/antigravity/README.md) |
| OpenCode | Reads root `AGENTS.md` and `.agents/skills/` or `plugin/skills/`: [adapters/antigravity/README.md](../adapters/antigravity/README.md#opencode-integration) |
| Claude Code | `claude plugin marketplace add SoulCraft-Org/codysseus` then `claude plugin install codysseus@codysseus` |

## Where it works

| Skill | Chat / Shell-free | Desktop & CLI Agents (Antigravity, OpenCode, Ollama, Zed, Goose, Claude Code) |
|---|---|---|
| `plan` | Visual tables and worker briefs | Full visual plan, GitHub issues, parallel worktrees/workers, `watch_workers.py` |
| `merge` | Reviews pasted diff (`MERGE`/`BLOCK`) | Fresh independent review, correction check, pinned head SHA comment, squash merge / queue |
| `equip` | Setup and token-budget checklist | Inventory, usage check, progressive deferral, connector/config repairs |
| `find-plugin` | Answers from active session listing | Searches open-source, Antigravity, MCP, OpenCode, and Claude catalogs equally |
| `plain-voice` | Full rewrite and review | Full rewrite and review |
| `visibility` | Audit checklist | Full org/user visibility, Pages, email, secret scanning, and term audit |

Each skill checks for `gh`, `git`, `claude`, or local catalogs first and degrades cleanly to a shell-free checklist or diff review when running without terminal tools.

## Measured baseline

| Lift | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |
|---|---|---|---|
| `plan` | ✅ +1.00 | ✅ +0.89 | ✅ +0.67 |
| `merge` | ✅ +0.22 | ✅ +0.89 | ✅ +0.22 |
| `equip` | ✅ +0.33 | ✅ +0.33 | ✅ +0.33 |
| `find-plugin` | ✅ +0.67 | ✅ +0.67 | ✅ +0.67 |
| `plain-voice` | ✅ +0.33 | ✅ +0.67 | ✅ +0.44 |
| `visibility` | ✅ +0.33 | ✅ +0.33 | ✅ +0.33 |

Baseline lift (with plugin minus without) was measured over the 18 tasks in [evals/](evals/) using `claude plugin eval` on 2026-11-15 (`plan` and `visibility` re-measured 2026-11-19 at plugin 0.4.1 under previous name Claudius). Reports: [quality/evals](https://github.com/SoulCraft-Org/codysseus/tree/main/quality/evals).

## What it runs and changes

| Component | Count |
|---|---|
| Skills (instructions only) | 6 |
| Scripts | 1: `plan/scripts/watch_workers.py` |
| Hooks, MCP servers, binaries | 0 |

| Skill | Runs | Changes |
|---|---|---|
| `plan` | `gh`, `git`, `python3 watch_workers.py` | GitHub issues in your repo; worker branches/sessions; a state file and `.lock` in `$TMPDIR` |
| `merge` | `gh`, `git` | A PR verdict comment and a squash merge or queue entry at the reviewed commit SHA |
| `equip` | `claude plugin`, local config tools (when present) | Audits and repairs broken plugins/connectors, configures progressive loading, cleans orphaned project entries |
| `find-plugin` | Optional `claude plugin install` / `npx skills` | Searches all ecosystems equally; installs only user-approved or reversible verified picks with license shown |
| `plain-voice` | nothing | Nothing; returns text and change table |
| `visibility` | `gh api`, `git clone`, `curl` | Enables secret scanning/push protection on public repos, sets private repo Pages private, reports counts |

The plugin collects nothing and sends nothing of its own. `watch_workers.py` reads branches, PRs, and checks through your signed-in `gh` CLI, reads local worktree paths with read-only `git`, and stores only timestamps and SHAs in `$TMPDIR`. Details: [PRIVACY.md](https://github.com/SoulCraft-Org/codysseus/blob/main/PRIVACY.md).

Codysseus is an independent open-source project by SoulCraft and is not affiliated with Anthropic, Google, or any model vendor. Source: [SoulCraft-Org/codysseus](https://github.com/SoulCraft-Org/codysseus). Credits: [NOTICE](NOTICE).
