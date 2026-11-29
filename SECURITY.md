# Security

## Report a vulnerability

| Way | Use it for |
|---|---|
| [Report a vulnerability](https://github.com/SoulCraft-Org/codysseus/security/advisories/new) (GitHub private reporting) | Anything in this repo |

Please do not open a public issue. A person replies.

## How outside code is kept safe

| Control | Where |
|---|---|
| Every fork run waits for a maintainer to approve it and gets no secrets | Repo settings; `pull_request`, never `pull_request_target` with a fork checkout |
| An outside PR merges as sent only on allowlisted paths. Every merge is at the reviewed head SHA, after the checks and a fresh independent AI review pass | [`tools/merge_policy.json`](tools/merge_policy.json), beside `tools/merge_policy.py` |
| Build, CI, dependency and gate changes are rebuilt by the orchestrator, never merged as sent | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| Secret scanning and push protection on | Repo settings |
| Only a push to main publishes the pages, after the privacy gate passes; a revert republishes them | [`.github/workflows/pages.yml`](.github/workflows/pages.yml) |
