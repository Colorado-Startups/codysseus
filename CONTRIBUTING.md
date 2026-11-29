# Contributing

Thank you for helping. Every contribution takes the same path, and AI agents run most of it.

```mermaid
flowchart LR
  I[Idea in Discussions] --> A[Issue] --> F[Fork and branch] --> PR[Pull request]
  PR --> C[Checks after an approved run] --> R[One fresh AI review]
  R --> M{Paths}
  M -->|AI-mergeable| S[Squash merge]
  M -->|maintainer-only| B[Rebuilt with your credit]
```

## 1. Start

| You have | Do |
|---|---|
| An idea | Open a [Discussion in Ideas](https://github.com/SoulCraft-Org/codysseus/discussions/categories/ideas) |
| A bug | Open an issue with the bug form |
| A security problem | [`SECURITY.md`](SECURITY.md); never a public issue |
| Time now | Pick a [`good first issue`](https://github.com/SoulCraft-Org/codysseus/labels/good%20first%20issue) |

## 2. Run it

```bash
git clone https://github.com/<you>/codysseus
cd codysseus
node --test tests/*.test.mjs   # nothing to install
node <git-crafter>/quality/collect.mjs --config quality/config.json --local   # the full page, on your machine only
```

## 3. Change it

| Rule | Why |
|---|---|
| One change per pull request, with a test for code | Small PRs review fast |
| `node --test tests/*.test.mjs` passes before you push | CI runs the same, then `bash tests/engine-tests.sh` beside the pinned engine |
| Sign off each commit: `git commit -s` | The DCO check requires it |
| No secrets, personal data or contact data | The repo is public |
| Say so when an AI tool wrote part of the change | Reviewers read it with that in mind |

## 4. Review and merge

| Your PR changes | What happens |
|---|---|
| Only paths on `ai_mergeable` in [`tools/merge_policy.json`](tools/merge_policy.json), beside `tools/merge_policy.py` | An AI agent squash-merges it once the checks and a fresh independent AI review pass |
| Any other path: dependencies, build config, CI, hooks, gates, these docs | The orchestrator rebuilds it as its own PR with you as `Co-authored-by`. It links the new PR from yours |

Check your paths first: `python3 -I tools/merge_policy.py --base origin/main`. An AI review is the approval. The agent merges once the checks and one fresh independent review pass at the head commit (with any corrections verified). A fork's workflow run waits for a maintainer to approve it. It gets no secrets.
