# Open it as a Code Project

**Outcome:** **Codysseus (`v2.0.0`)** sets up your desktop coding apps (**Antigravity, OpenCode, Ollama, Zed, Goose, and Claude Desktop**) as an autonomous build system. You give the objective and vision, and agents plan, build, review, and merge while escalating only Owner's Queue items (product vision, paid billing, passwords/sign-ins, macOS admin dialogs, or irreversible deletes).

| Step | Command / File | Result |
|---|---|---|
| Install across desktop apps | `node tools/install.mjs --with-browser-mcp` | Wires shared rules, Browser MCP, and OpenCode/Zed/Goose/Claude/Antigravity |
| Add repo contract | `AGENTS.md` + `CLAUDE.md` | Loads project rules once per session across peers |
| Track roadmap & quality | [Project #12](https://github.com/orgs/SoulCraft-Org/projects/12) · [Live Pages](https://soulcraft-org.github.io/codysseus/) | Visual cards, CI checks, and pinned-SHA merges |

A Claude Code Project is a beta feature of the Claude desktop app and claude.ai/code. It needs a Pro, Max or Ultra plan ([Claude Code Projects](https://code.claude.com/docs/en/claude-projects), read 2026-11-26). Each thread is a cloud session on its own branch of an attached repo.

```mermaid
flowchart LR
  A[1 Create the Project<br/>attach repos, paste instructions] --> B[2 Paste the setup prompt<br/>as the first message] --> C[3 Ask for one change<br/>PR comes back]
```

| # | Do | Where |
|---|---|---|
| 1 | Create a Project, attach the one or two repos most tasks touch, and paste Git Crafter's `instructions.md`, filled in, into its instructions. They hold 16,000 characters at most ([Claude Code Projects](https://code.claude.com/docs/en/claude-projects), read 2026-11-26) | Code tab of the desktop app, or claude.ai/code |
| 2 | Paste the [setup prompt](#setup-prompt) as the first message. The thread reads a file and pushes a branch in each repo, then checks its files. An attached repo can fail to connect ([Claude Code Projects](https://code.claude.com/docs/en/claude-projects), read 2026-11-26) | The project chat |
| 3 | Ask for one change. The thread branches and opens a PR | The project chat |

Then score it: copy the [Code Project pages](../templates/claude/code-project/README.md#pages) to the project's private repo.

## What a cloud thread loads

| Thread loads | Thread does not load | Do |
|---|---|---|
| Plugins, skills and connectors enabled on your claude.ai account | Plugins and MCP servers installed on your machine | Enable each at [claude.ai/customize/plugins](https://claude.ai/customize/plugins) or [claude.ai/customize/connectors](https://claude.ai/customize/connectors), or run the thread as a Remote Control session |

Source: [Claude Code Projects](https://code.claude.com/docs/en/claude-projects), "Get skills, plugins, connectors, and tools into threads", read 2026-11-25.

## Instructions and the setup check

Git Crafter holds them, so they live in one place: [templates/projects](https://github.com/SoulCraft-Org/git-crafter/tree/main/templates/projects). Its `instructions.md` is the text to paste, and its README holds the first-message setup check and the smoke test. The [Code Project template](../templates/claude/code-project/README.md) adds the Claude-only parts.

## Setup prompt

Paste this as the first message of the first thread. Each line is one step the thread can check off.

| # | The prompt says |
|---|---|
| 1 | Read `CLAUDE.md` and `AGENTS.md` first |
| 2 | Keep `AGENTS.md` as the lean source, and have `CLAUDE.md` import it with `@AGENTS.md` |
| 3 | Add `.claude/settings.json`: allow this repo's own test and lint commands, and deny reads of secrets |
| 4 | Keep the repo's CI. Add Git Crafter's `ci.yml` only when the repo has none |
| 5 | Apply Git Crafter's `setup.json` rows, and require the CI check in a ruleset. A cloud thread cannot write these settings, so it files each as an issue for a local thread ([limits](../templates/claude/code-project/README.md#limits)) |
| 6 | Open a draft pull request. Never print a key value. Ask before spending money |

## What it costs

| Cost | Rule |
|---|---|
| Fixed context | The instructions and each repo's `CLAUDE.md` load in every thread. Move long procedures into skills |
| Idle threads | A thread revived after the one-hour cache lifetime reads its whole context again ([Claude Code Projects](https://code.claude.com/docs/en/claude-projects), read 2026-11-25), so a fresh thread is cheaper |
| Reviews | Local `/code-review` first. Per-push reviews multiply cost |

The same `AGENTS.md` contract and rules work across **Antigravity, OpenCode, Ollama, Zed, Goose, and Claude Desktop**. Run `node tools/install.mjs --with-browser-mcp` once to install shared rules and Browser MCP configuration.
