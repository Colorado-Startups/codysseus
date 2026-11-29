# Universal Browser MCP Guide

Connect any Codysseus desktop client to Chrome, Brave, Edge, or Safari over local MCP without sharing passwords or session tokens.

```mermaid
flowchart LR
  subgraph Browsers
    CH["Google Chrome 144+"]
    BR["Brave"]
    ED["Microsoft Edge"]
    SA["Safari WebKit"]
  end
  CDP["chrome-devtools-mcp<br/>(--autoConnect or loopback CDP)"]
  WD["safaridriver WebDriver<br/>(macOS local WebKit)"]
  subgraph Clients["Codysseus Desktop Hosts"]
    AG["Antigravity / OpenCode<br/>Zed / Goose / Ollama"]
    CD["Claude Desktop<br/>(macOS sandbox -> loopback URL)"]
  end
  CH --> CDP
  BR --> CDP
  ED --> CDP
  SA --> WD
  CDP --> AG
  CDP --> CD
  WD --> AG
```

## Browser Setup Matrix (`read 2026-11-29`)

| Browser | Protocol | Setup Command or URL (`read 2026-11-29`) | Starter Template |
|---|---|---|---|
| Google Chrome (`144+`) | Chromium CDP | Turn on **Allow remote debugging for this browser instance** at `chrome://inspect/#remote-debugging` (`read 2026-11-29`) | [antigravity.mcp.json](browser-mcp/antigravity.mcp.json) |
| Brave | Chromium CDP | Launch with `--remote-debugging-port=9222` on `127.0.0.1` using a dedicated `--user-data-dir` (`read 2026-11-29`) | [chromium-cdp.mcp.json](browser-mcp/chromium-cdp.mcp.json) |
| Microsoft Edge | Chromium CDP | Launch with `--remote-debugging-port=9222` on `127.0.0.1` using a dedicated `--user-data-dir` (`read 2026-11-29`) | [chromium-cdp.mcp.json](browser-mcp/chromium-cdp.mcp.json) |
| Safari | WebKit WebDriver | Run `safaridriver --enable` once and enable **Develop > Allow Remote Automation** in Safari (`read 2026-11-29`) | Native macOS `safaridriver` |

Safari uses WebKit WebDriver because Safari does not expose a Chromium DevTools Protocol socket (`read 2026-11-29`).

## Desktop Client Config Matrix (`read 2026-11-29`)

| Desktop Client | Config File Path | Config Key | Recommended Browser Flag (`read 2026-11-29`) |
|---|---|---|---|
| Antigravity | `~/.gemini/config/mcp_config.json` (or `.agents/mcp_config.json`) | `mcpServers` | Built-in side-panel browser (`v2.30.0+`), or `--autoConnect` (`read 2026-11-29`) |
| Claude Desktop | `~/Library/Application Support/Claude/claude_desktop_config.json` | `mcpServers` | `--browserUrl=http://127.0.0.1:9222` (macOS app sandbox blocks `--autoConnect`, `read 2026-11-29`) |
| OpenCode | `~/.config/opencode/opencode.json` | `mcp` | `--autoConnect` or `--browserUrl=http://127.0.0.1:9222` (`read 2026-11-29`) |
| Zed | `~/.config/zed/settings.json` | `context_servers` | `--autoConnect` or `--browserUrl=http://127.0.0.1:9222` (`read 2026-11-29`) |
| Goose | `~/.config/goose/config.yaml` | `extensions` | `--autoConnect` or `--browserUrl=http://127.0.0.1:9222` (`read 2026-11-29`) |
| Ollama | Host MCP client config | Same host key | Model runtime connects through any configured MCP host client above |

### Goose YAML Snippet (`~/.config/goose/config.yaml`)

```yaml
extensions:
  chrome-devtools:
    type: stdio
    cmd: npx
    args: ["-y", "chrome-devtools-mcp@latest", "--autoConnect"]
    enabled: true
```

## Safety Boundaries

| Rule | Why (`read 2026-11-29`) |
|---|---|
| Bind CDP only to `127.0.0.1` | Never pass `--remote-debugging-address=0.0.0.0`; loopback prevents LAN access |
| Use CLI sign-in handoff | Never store passwords, cookies, or tokens inside MCP config files or prompts |
| Stop at sign-in, 2FA, CAPTCHA, or paywall | Human completes authentication and payments directly before resuming the task |

## Readiness Collector

Running Quality locally checks `desktop_clients.browser_mcp_ready` in [`desktop-clients.mjs`](../../../collectors/desktop-clients/desktop-clients.mjs), inspecting only server names and commands across installed MCP hosts without reading secrets (`read 2026-11-29`).

## Sources (`read 2026-11-29`)

- [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- [Antigravity Browser Use](https://antigravity.google/docs/browser)
- [Antigravity MCP](https://antigravity.google/docs/mcp)
- [Apple Safari WebDriver](https://developer.apple.com/documentation/webkit/testing-with-webdriver-in-safari)
