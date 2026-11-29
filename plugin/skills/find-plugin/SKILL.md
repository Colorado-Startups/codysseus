---
name: find-plugin
description: Searches open-source, Antigravity, MCP, OpenCode, and Claude plugin ecosystems equally to recommend or install the best capability for a task. Use when asked whether a plugin, skill, or connector exists.
compatibility: Searches local catalogs, MCP listings, and marketplace metadata when file or shell tools exist; optional CLI (claude, npx) installs chosen picks. Without shell or file tools, answers from the session listing.
---

# Find plugin

**Outcome:** Codysseus sets up desktop and CLI coding agents (Antigravity, OpenCode, Claude) as an autonomous engineering system across GitHub and Cloudflare using frontier and open-weight models.

Answer "is there a plugin, skill, or connector for X?" by searching across open-source registries, Antigravity marketplace/skills, MCP servers, OpenCode, and Claude catalogs equally on capability, maintenance, and license.

Requires no single CLI: reads available catalogs directly and invokes `claude` or `npx` only when installing an approved package.

No shell or file tool: answer from the active session's skill listing and connector tool names, and state plainly which external catalogs could not be read.

```mermaid
flowchart LR
  N[Need] --> O{Active now?} -->|yes| U[Name and use]
  O -->|no| S[Search all ecosystems equally] --> T[Compare table] --> I[Enable or author skill]
  S --> G{Nothing fits?} -->|yes| C[Author portable SKILL.md]
```

| # | Step | Do |
|---|---|---|
| 1 | Active now | Check current session skills, MCP tools, `.agents/skills/`, and `.claude/skills/`. If an active capability fits, name it and use it |
| 2 | Search equally | Query across Antigravity marketplace (`search_marketplace` or local plugin configs), open-source skill/MCP registries (GitHub, `agentskills.io`, MCP servers), OpenCode skills, and `~/.claude/plugins/marketplaces/` catalogs by keyword |
| 3 | Evaluate | Rank strictly by task fit, active maintenance, security posture, and license (Apache-2.0, MIT, etc.) with zero vendor bias |
| 4 | Answer | Output one table: `need`, `pick`, `ecosystem`, `license`, `install/enable with`, `auth needed`. Enable or install reversible verified picks (`claude plugin install <name>@<marketplace>` or `npx skills add <owner/repo>`) when tools allow, or state a platform sign-in as one exact line |
| 5 | Nothing fits | Say so plainly and offer to write a small portable `SKILL.md` compatible with Antigravity, OpenCode, and Claude |

| Ecosystem | Where to check |
|---|---|
| Antigravity | Marketplace (`search_marketplace`), `.agents/skills/`, `~/.gemini/config/plugins/` |
| Open-source & MCP | GitHub repositories, `agentskills.io`, MCP registries, `npx skills` |
| OpenCode | `AGENTS.md` skill paths, `.agents/skills/`, OpenCode plugin configs |
| Claude | `~/.claude/plugins/marketplaces/`, `Customize > Plugins` / `Connectors` |

| Never | Why |
|---|---|
| Rank one vendor first by default | Evaluate open-source, Antigravity, MCP, OpenCode, and Claude picks equally |
| Install without showing source and license | Keep dependencies transparent and auditable |
| Invent a listing when offline | State clearly which catalogs could not be inspected |
