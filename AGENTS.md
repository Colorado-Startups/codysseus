# AGENTS.md: Codysseus

Instructions for coding agents and contributors working in `Colorado-Startups/codysseus`.

| Topic | Rule |
| --- | --- |
| Scope | Offline catalog preview, evidence-bound model ranking, and reversible desktop routing CLI (`Apache-2.0`) |
| Runtime & Checks | Node `>=24`. Run `npm run check:dashes` (`node tools/check-dashes.mjs`), `npm run typecheck` (`tsc --noEmit`), and `npm test` (`node --test tests/*.test.ts`). Demo commands: `npm run demo`, `npm run rank:demo` |
| Shipping | Branch off `main`, commit with `git commit -s` (DCO), push, and open a pull request. Never push directly to `main` |
| Public repo hygiene | Never commit secrets, API keys, tokens, personal data, or private repo names |
| Security | Follow [SECURITY.md](SECURITY.md) and [THREAT-MODEL.md](THREAT-MODEL.md), using GitHub private vulnerability reporting via the repository's **Security** tab; never open public issues for security bugs |
| Work tracking | Bounded bugs and quick fixes go in GitHub Issues (`P0` to `P3`, off board); features and improvements go on Project Board `#51` as session-sized mini-plans; security bugs go privately via `SECURITY.md` |
| Writing | Plain English, concise tables/diagrams, zero em dashes or spaced en dashes |
