---
name: equip
description: Audits installed plugins, skills, and MCP servers across Antigravity, OpenCode, and Claude; enables progressive on-demand loading; repairs broken connectors; and trims unused baseline load. Use when sessions feel heavy or when setting up an agent workspace.
compatibility: Supports Antigravity, OpenCode, and Claude Code CLI (claude, agy, opencode). Without a shell it writes a setup and token-budget checklist.
---

# Equip

**Outcome:** Codysseus sets up desktop and CLI coding agents (Antigravity, OpenCode, Claude) as an autonomous engineering system across GitHub and Cloudflare using frontier and open-weight models.

Treat official marketplaces, Antigravity plugins, OpenCode skills, MCP servers, and open-source community plugins equally. Prefer progressive on-demand loading (compact names up front, skill bodies and MCP schemas loaded on use) over forcing unused tools permanently into every turn or locking into one vendor.

Requires no single client: uses `claude`, `agy`, or `opencode` configuration when available.

No shell (`command -v claude`, `agy`, and `opencode` unavailable): output the step 4 audit table as a checklist for the client's plugin and connector settings, with `?` where recent use is unknown, and change nothing yourself.

```mermaid
flowchart LR
  I[Inventory] --> U[Usage] --> L[On-demand load] --> T[Report table] --> F[Add, fix, or trim] --> B[Budget] --> M[Measure]
```

| Ecosystem | Where | Rule |
|---|---|---|
| Official & first-party | Antigravity marketplace, OpenCode registries, Claude directories | Evaluate on capability and fit; load on demand |
| Open-source & community | GitHub repos, `agentskills.io`, `.agents/skills/`, MCP servers | Inspect repo and license; trust equally with official packs |
| Workspace & local | `.claude/skills/`, `.agents/skills/`, custom adapters | Keep scoped cleanly alongside upstream skills |

| # | Step | Do |
|---|---|---|
| 1 | Inventory | Inspect active skills, plugins, and MCP servers via `claude plugin list --json`, workspace `.agents/skills/`, `~/.gemini/config/plugins/`, OpenCode config, or the session tool listing |
| 2 | Usage | Count recent Skill, Agent, and MCP calls across session transcripts or logs; flag items unused for 14+ days or project records whose folder no longer exists |
| 3 | On-demand load | Keep always-on metadata compact and defer skill bodies and MCP tool schemas until invoked (`ENABLE_TOOL_SEARCH` on, progressive skill loading) |
| 4 | Report | Output one table: component, ecosystem/license, recent use, action (`keep`, `load-on-demand`, `fix`, `toggle`, `remove`), always-on tokens. Act on reversible fixes right away |
| 5 | Add or adopt | Install missing needed capabilities from open-source, Antigravity, OpenCode, or Claude registries by merit and license |
| 6 | Fix | Repair broken plugins, stale project records whose path is gone (`claude plugin uninstall --scope project` inside or cleaned from records), or unauthenticated connectors via config or CLI. Escalate only platform-forced sign-in, billing, or CAPTCHA as one exact line |
| 7 | Trim safely | Disable, scope to a workspace, or remove genuinely unused, duplicate, or noisy plugins when progressive deferral is unavailable or the user prefers a leaner workspace |
| 8 | Budget | Check listing truncation (`/doctor`, `/skill-doctor`, or client budget checks); tune `skillListingBudgetFraction` or trim verbose descriptions when skills drop |
| 9 | Measure | Report per-plugin always-on tokens (`claude plugin details <name>`, `/context`, or listing size) and verified active tools; suggest fresh sessions or batched runs to keep context light |

| Never | Why |
|---|---|
| Force proprietary packs or penalize open-source plugins | Judge every tool by capability, security, and license |
| Open secret files to inspect servers | Use CLI status commands or config metadata |
| Change default approval modes silently | Respect the owner's security and approval policy |
