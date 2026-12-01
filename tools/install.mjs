#!/usr/bin/env node
// Cross-platform Tekton setup for Antigravity, Claude Desktop, OpenCode, Zed, Goose, and Ollama.
// Configures shared skills (~/.agents/skills/tekton) and optional local browser MCP entries safely.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
export const CLIENT_IDS = ['antigravity', 'claude-desktop', 'opencode', 'zed', 'goose', 'ollama'];

/** Validate that a CDP browser URL targets localhost/loopback without credentials. */
export function validateBrowserUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid browser URL: ${rawUrl}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Browser URL must use http or https: ${rawUrl}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Browser URL must not contain credentials');
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Browser URL must point to loopback (127.0.0.1, localhost, or [::1]), got: ${parsed.hostname}`);
  }
  return parsed.origin;
}

function claudeConfigPath(home, platform) {
  if (platform === 'win32') return path.join(home, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json');
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  return path.join(home, '.config', 'Claude', 'claude_desktop_config.json');
}

/** Probe home directory for supported desktop coding clients and their MCP config locations. */
export function detectClients(home = os.homedir(), platform = process.platform) {
  const root = path.resolve(home);
  const specs = [
    {
      id: 'antigravity',
      name: 'Antigravity',
      kind: 'json',
      sectionKey: 'mcpServers',
      markers: [path.join(root, '.gemini')],
      configPath: path.join(root, '.gemini', 'config', 'mcp_config.json'),
    },
    {
      id: 'claude-desktop',
      name: 'Claude Desktop',
      kind: 'json',
      sectionKey: 'mcpServers',
      markers: [
        path.join(root, 'Library', 'Application Support', 'Claude'),
        path.join(root, 'AppData', 'Roaming', 'Claude'),
        path.join(root, '.config', 'Claude'),
      ],
      configPath: claudeConfigPath(root, platform),
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      kind: 'json',
      sectionKey: 'mcp',
      markers: [path.join(root, '.config', 'opencode'), path.join(root, '.local', 'share', 'opencode')],
      configPath: path.join(root, '.config', 'opencode', 'opencode.json'),
    },
    {
      id: 'zed',
      name: 'Zed',
      kind: 'json',
      sectionKey: 'context_servers',
      markers: [path.join(root, '.config', 'zed'), path.join(root, 'Library', 'Application Support', 'Zed')],
      configPath: path.join(root, '.config', 'zed', 'settings.json'),
    },
    {
      id: 'goose',
      name: 'Goose',
      kind: 'yaml',
      sectionKey: 'extensions',
      markers: [path.join(root, '.config', 'goose'), path.join(root, '.local', 'share', 'goose')],
      configPath: path.join(root, '.config', 'goose', 'config.yaml'),
    },
    {
      id: 'ollama',
      name: 'Ollama',
      kind: 'manual',
      sectionKey: null,
      markers: [path.join(root, '.ollama')],
      configPath: path.join(root, '.ollama'),
    },
  ];
  return specs.map((spec) => ({
    ...spec,
    detected: spec.markers.some((m) => existsSync(m)),
  }));
}

function browserEntryFor(clientId, browserUrl) {
  if (clientId === 'antigravity') {
    return { command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest', '--autoConnect'] };
  }
  if (clientId === 'claude-desktop') {
    return { command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest', `--browserUrl=${browserUrl}`] };
  }
  if (clientId === 'opencode') {
    return { type: 'local', command: ['npx', '-y', 'chrome-devtools-mcp@latest', `--browserUrl=${browserUrl}`], enabled: true };
  }
  if (clientId === 'zed') {
    return { command: { path: 'npx', args: ['-y', 'chrome-devtools-mcp@latest', `--browserUrl=${browserUrl}`] } };
  }
  throw new Error(`Unsupported JSON MCP client: ${clientId}`);
}

/** Merge a single MCP server entry into a strict JSON object string without touching unrelated keys. */
export function mergeJsonMcpConfig(rawText, sectionKey, serverName, entry) {
  const trimmed = rawText.trim();
  const config = trimmed === '' ? {} : JSON.parse(rawText);
  if (config === null || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('Existing config is not a JSON object');
  }
  const existingSection = config[sectionKey];
  if (existingSection !== undefined && (existingSection === null || typeof existingSection !== 'object' || Array.isArray(existingSection))) {
    throw new Error(`Existing ${sectionKey} field is not a JSON object`);
  }
  const nextSection = { ...(existingSection ?? {}), [serverName]: entry };
  return `${JSON.stringify({ ...config, [sectionKey]: nextSection }, null, 2)}\n`;
}

/** Idempotently ensure Goose YAML contains an active chrome-devtools extension entry under extensions:. */
export function mergeGooseYaml(rawText, browserUrl = 'http://127.0.0.1:9222') {
  const safeUrl = validateBrowserUrl(browserUrl);
  const eol = rawText.includes('\r\n') ? '\r\n' : '\n';
  const lines = rawText.length ? rawText.split(/\r?\n/) : [];
  let extIdx = -1;
  let extEnd = lines.length;
  let childIndent = null;

  for (let i = 0; i < lines.length; i++) {
    const clean = lines[i].replace(/#.*$/, '').trimEnd();
    if (!clean.trim()) continue;
    const indent = lines[i].length - lines[i].trimStart().length;
    if (extIdx === -1) {
      if (indent === 0 && /^extensions\s*:/.test(clean.trim())) extIdx = i;
      continue;
    }
    if (indent === 0) {
      extEnd = i;
      break;
    }
    if (childIndent === null && indent > 0) childIndent = lines[i].slice(0, indent);
    if (childIndent !== null && indent === childIndent.length && /^[A-Za-z0-9_.-]+\s*:/.test(clean.trim())) {
      const keyName = clean.trim().split(':')[0].trim();
      if (keyName === 'chrome-devtools') return rawText;
    }
  }

  const indentStr = childIndent ?? '  ';
  const block = [
    `${indentStr}chrome-devtools:`,
    `${indentStr}  type: stdio`,
    `${indentStr}  cmd: npx`,
    `${indentStr}  args: ["-y", "chrome-devtools-mcp@latest", "--browserUrl=${safeUrl}"]`,
    `${indentStr}  enabled: true`,
  ];

  if (extIdx === -1) {
    const base = rawText.trimEnd();
    const outLines = ['extensions:', ...block];
    return (base ? `${base}${eol}${outLines.join(eol)}` : outLines.join(eol)) + eol;
  }

  const extHeader = lines[extIdx].replace(/#.*$/, '').trim();
  const nextLines = [...lines];
  if (/^extensions\s*:\s*\{\s*\}\s*$/.test(extHeader) || /^extensions\s*:\s*\[\s*\]\s*$/.test(extHeader)) {
    nextLines[extIdx] = 'extensions:';
  }
  while (extEnd > extIdx + 1 && nextLines[extEnd - 1].trim() === '') extEnd--;
  nextLines.splice(extEnd, 0, ...block);
  return `${nextLines.join(eol).replace(/(?:\r?\n)+$/, '')}${eol}`;
}

function writeWithBackup(filePath, content, dryRun) {
  const existed = existsSync(filePath);
  const old = existed ? readFileSync(filePath, 'utf8') : '';
  if (existed && old === content) return { backedUp: false, changed: false };
  const backedUp = Boolean(existed && old.length > 0);
  if (dryRun) return { backedUp, changed: true };
  mkdirSync(path.dirname(filePath), { recursive: true });
  if (backedUp) copyFileSync(filePath, `${filePath}.bak`);
  writeFileSync(filePath, content);
  return { backedUp, changed: true };
}

function displayPath(filePath, home) {
  return filePath.startsWith(home) ? `~${filePath.slice(home.length)}` : filePath;
}

/** Install Tekton skills and optionally wire loopback browser MCP across desktop clients. */
export function runInstall(options = {}) {
  const home = path.resolve(options.home ?? os.homedir());
  const platform = options.platform ?? process.platform;
  const dryRun = Boolean(options.dryRun);
  const withBrowserMcp = Boolean(options.withBrowserMcp);
  const browserUrl = validateBrowserUrl(options.browserUrl ?? 'http://127.0.0.1:9222');

  const requestedList = options.clients
    ? Array.isArray(options.clients)
      ? options.clients
      : String(options.clients).split(',').map((s) => s.trim()).filter(Boolean)
    : null;
  if (requestedList && !(requestedList.length === 1 && requestedList[0] === 'all')) {
    for (const id of requestedList) {
      if (!CLIENT_IDS.includes(id)) throw new Error(`Unknown client: ${id}`);
    }
  }

  const skillsDest = path.join(home, '.agents', 'skills', 'tekton');
  const legacySkillsDest = path.join(home, '.agents', 'skills', 'codysseus');
  const legacySkillsPath = existsSync(legacySkillsDest) ? displayPath(legacySkillsDest, home) : null;
  const skillsSrc = path.join(REPO_ROOT, 'plugin', 'skills');
  const agentsSrc = path.join(REPO_ROOT, 'AGENTS.md');
  if (!dryRun) {
    mkdirSync(skillsDest, { recursive: true });
    if (existsSync(skillsSrc)) cpSync(skillsSrc, path.join(skillsDest, 'skills'), { recursive: true });
    if (existsSync(agentsSrc)) cpSync(agentsSrc, path.join(skillsDest, 'AGENTS.md'));
  }

  const allClients = detectClients(home, platform);
  const selectAll = requestedList && requestedList.length === 1 && requestedList[0] === 'all';
  const results = [];

  for (const client of allClients) {
    const selected = requestedList ? selectAll || requestedList.includes(client.id) : client.detected;
    if (!selected) {
      results.push({ id: client.id, name: client.name, status: 'skipped', reason: requestedList ? 'not_selected' : 'not_detected', config: displayPath(client.configPath, home) });
      continue;
    }
    if (client.kind === 'manual') {
      results.push({ id: client.id, name: client.name, status: client.detected ? 'detected' : 'ready', reason: 'uses_host_mcp_client', config: displayPath(client.configPath, home) });
      continue;
    }
    if (!withBrowserMcp) {
      results.push({ id: client.id, name: client.name, status: 'skills_only', config: displayPath(client.configPath, home) });
      continue;
    }
    const existing = existsSync(client.configPath) ? readFileSync(client.configPath, 'utf8') : '';
    const updated =
      client.kind === 'yaml'
        ? mergeGooseYaml(existing, browserUrl)
        : mergeJsonMcpConfig(existing, client.sectionKey, 'chrome-devtools', browserEntryFor(client.id, browserUrl));
    const { backedUp, changed } = writeWithBackup(client.configPath, updated, dryRun);
    const status = dryRun ? (changed ? 'would_update' : 'unchanged') : changed ? 'updated' : 'unchanged';
    results.push({ id: client.id, name: client.name, status, backedUp, config: displayPath(client.configPath, home) });
  }

  return { dryRun, withBrowserMcp, browserUrl, skillsPath: displayPath(skillsDest, home), legacySkillsPath, clients: results };
}

function parseArgs(argv) {
  const opts = { dryRun: false, withBrowserMcp: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--with-browser-mcp') opts.withBrowserMcp = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--home' && argv[i + 1]) opts.home = argv[++i];
    else if (a === '--clients' && argv[i + 1]) opts.clients = argv[++i];
    else if (a === '--browser-url' && argv[i + 1]) opts.browserUrl = argv[++i];
    else if (a === '--help' || a === '-h') opts.help = true;
    else throw new Error(`Unknown or incomplete flag: ${a}`);
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log('Usage: node tools/install.mjs [--dry-run] [--with-browser-mcp] [--browser-url http://127.0.0.1:9222] [--clients all|a,b] [--home <dir>] [--json]');
      process.exit(0);
    }
    const summary = runInstall(opts);
    if (opts.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`Tekton install (${summary.dryRun ? 'dry-run' : 'applied'}): skills -> ${summary.skillsPath}`);
      if (summary.legacySkillsPath) {
        console.log(`  Note: legacy ${summary.legacySkillsPath} still exists; move it to Trash once verified.`);
      }
      for (const c of summary.clients) console.log(`  - ${c.name} (${c.id}): ${c.status} [${c.config}]`);
    }
  } catch (err) {
    console.error(`install error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
