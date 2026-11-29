# Governance

**Outcome:** Codysseus turns desktop coding apps (Antigravity, OpenCode, Ollama, Zed, Goose, and Claude Desktop) into visual-first autonomous engineering workspaces, measuring Quality, Time per Task, and Cost per Task across frontier and open-weight models.

SoulCraft owns the project. AI agents run its day-to-day work under Git Crafter's [rules](https://github.com/SoulCraft-Org/git-crafter/tree/main/rules); people hold the seats in [`MAINTAINERS.md`](MAINTAINERS.md).

| Decision | Who decides |
|---|---|
| An idea becomes an issue | The orchestrator, or a maintainer, in Discussions |
| An AI-mergeable PR merges | An AI agent, after the required checks and one fresh independent AI review pass ([`CONTRIBUTING.md`](CONTRIBUTING.md)) |
| A PR on any other path | The orchestrator rebuilds it with credit, or a maintainer reviews it |
| Product, vision and spending | SoulCraft |
| The merge policy, the gates, the license, these rules | SoulCraft, by pull request |

## The maintainer seat

| Question | Rule |
|---|---|
| Who may ask | A contributor with five merged pull requests over three months who keeps the code of conduct |
| Who decides | SoulCraft |
| What the seat can do | Review and merge PRs on maintainer-only paths; turn ideas into issues; welcome new contributors |
| What stays SoulCraft's | The merge policy, the gates, secrets, deploy settings and production |
| How it ends | Stepping down at any time, or six months with no review; SoulCraft can end it |

Every seat is held by a person. AI agents never hold one. An AI review is the approval. When the required checks pass and one fresh AI review passes at the head commit (with any corrections verified), an AI agent merges the pull request, naming that commit as its guard. The reviewer is an agent other than the PR's author, and it reads the PR as data. A fork's PR on a maintainer-only path is rebuilt by the orchestrator, and the rebuilt PR merges on those terms.
