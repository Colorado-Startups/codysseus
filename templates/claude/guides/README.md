# Claude guides

**Outcome:** **Codysseus (`v2.0.0`)** sets up your desktop coding apps (**Antigravity, OpenCode, Ollama, Zed, Goose, and Claude Desktop**) as an autonomous build system: you give the objective and vision, and agents plan, build, review, and merge on their own, escalating only Owner's Queue items.

Core guides for API credentials, Code Projects, desktop MCP connectors, and universal browser control. Each opens with a diagram, then one table.

```mermaid
flowchart LR
  Q{What do you need?} -->|API credits, CI with no key| A[Claude API]
  Q -->|Cloud threads on a plan| P[Claude Code Projects]
  Q -->|One MCP server for the desktop app| M[Claude Desktop MCP]
  Q -->|Browser driving across 6 clients| B[Universal Browser MCP]
```

| Guide | Covers |
| --- | --- |
| [Claude API](claude-api.md) | Plan credits, workload identity federation, the keyless workflow in [ci/](ci/claude-keyless.yml) |
| [Claude Code Projects](claude-projects.md) | Cloud threads on a Claude plan. Setup is in the [Code Project template](../code-project/README.md) |
| [Claude Desktop MCP](claude-desktop-mcp.md) | A custom connector or a desktop extension, with the [loopback bridge](loopback-bridge/manifest.json) and a [skills server](skills-server/README.md) |
| Private personal repo Pages | Build-only workflow in [ci/pages-build-only.yml](ci/pages-build-only.yml) for private repos without Enterprise Cloud |
| [Universal browser MCP](browser-mcp.md) | Browser driving across Chrome, Brave, Edge, and Safari for Antigravity, Claude Desktop, OpenCode, Zed, Goose, and Ollama using [antigravity.mcp.json](browser-mcp/antigravity.mcp.json) and [chromium-cdp.mcp.json](browser-mcp/chromium-cdp.mcp.json) |

Your pages are never a website. Open the latest `pages` run: its artifacts hold `index.html` and `process.html` (`archive: false`, retained 7 days via [GitHub non-zipped artifacts](https://github.blog/changelog/2026-02-26-github-actions-now-supports-uploading-and-downloading-non-zipped-artifacts/), read 2026-11-28; Git Crafter `actions/pages` v7.2.0 writes no job summary). Private Pages sites require an organization on Enterprise Cloud rather than a Free personal repo ([creating a site](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site), [site visibility](https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/changing-the-visibility-of-your-github-pages-site), read 2026-11-28). On a Claude plan, you can also ask Claude to publish the page to you as a private artifact.

Every vendor claim cites the vendor's page and the date it was read. No key value appears anywhere: CLI logins and OAuth first, variable names only. The pages change, so read the cited page again before you rely on a figure.
