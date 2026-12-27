# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `main` (`0.1.x`) | Yes |
| Older commits | No |

## Reporting a Vulnerability

Do not open a public issue for a security vulnerability. Use GitHub private vulnerability reporting on this repository:

1. Open [Report a vulnerability](https://github.com/Colorado-Startups/codysseus/security/advisories/new) on the repository **Security** tab.
2. Include the affected files or commands, minimal reproduction steps, and potential impact.
3. Exclude secrets, API keys, tokens, personal data, and private workspace paths.

```mermaid
flowchart LR
  R["Reporter"] -->|"private advisory"| M["Maintainer"] --> F["Fix in private fork"] --> P["Patch and disclosure"]
```

## Security Boundaries in Scope

| Boundary | Contract |
| --- | --- |
| Plugin pin and version allowlist | `adapters/devin-acp/index.js` is SHA-256 pinned in `src/sandbox.ts` and fails closed on unverified OpenCode versions, mismatched `CODYSSEUS_CLIENT`, or mismatched workspace directories |
| Sandbox and transaction roots | Directory validation rejects symlinks, hardlinks, any group/other permission bits (`0o077`), root/home directories, and unmanaged target files |
| Global settings guard | Real-input workspace and ACP profile writes unconditionally reject global OpenCode, Devin, legacy Windsurf (now Devin Desktop / Antigravity), legacy Cursor (now Grok Build), and other AI desktop/CLI settings directories |
| Zero-cost abort | `team run` aborts immediately on any nonzero, null, or missing step cost and rolls back workspace changes in `finally` |
| Redaction | Real-input stdout and stderr remain aggregate-only and omit model IDs, provider names, families, pools, prompts, commands, and paths |

## Disclosure Expectations

Maintainers review private advisories, verify fixes in a private workflow when appropriate, and coordinate public disclosure after a fix is available. This repository runs no telemetry or outbound upload steps.

## Baseline Protections

| Control | Detail |
| --- | --- |
| Fork PR safety | First-time external contributor workflows wait for approval and never receive secrets |
| Secret hygiene | GitHub secret scanning, push protection, and Dependabot security updates are enabled |
| Commit sign-off | Contributions use `git commit -s` (DCO) with no personal data or credentials |
