import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { collect } from '../collectors/desktop-clients/desktop-clients.mjs';
import { mergeGooseYaml, mergeJsonMcpConfig, runInstall, validateBrowserUrl } from '../tools/install.mjs';

test('install: validateBrowserUrl allows loopback and rejects remote or credentialed URLs', () => {
  assert.equal(validateBrowserUrl('http://127.0.0.1:9222'), 'http://127.0.0.1:9222');
  assert.equal(validateBrowserUrl('http://localhost:9222/'), 'http://localhost:9222');
  assert.equal(validateBrowserUrl('http://[::1]:9222'), 'http://[::1]:9222');
  assert.throws(() => validateBrowserUrl('http://192.168.1.5:9222'), /loopback/);
  assert.throws(() => validateBrowserUrl('https://evil.example/cdp'), /loopback/);
  assert.throws(() => validateBrowserUrl('http://user:pass@127.0.0.1:9222'), /credentials/);
  assert.throws(() => validateBrowserUrl('file:///etc/passwd'), /http or https/);
});

test('install: mergeJsonMcpConfig preserves existing keys and throws on malformed JSON', () => {
  const input = JSON.stringify({ theme: 'light', mcpServers: { existing: { command: 'echo' } } });
  const out = JSON.parse(mergeJsonMcpConfig(input, 'mcpServers', 'chrome-devtools', { command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest'] }));
  assert.equal(out.theme, 'light');
  assert.deepEqual(out.mcpServers.existing, { command: 'echo' });
  assert.equal(out.mcpServers['chrome-devtools'].command, 'npx');
  assert.throws(() => mergeJsonMcpConfig('{ broken json', 'mcpServers', 'chrome-devtools', { command: 'npx' }));
  assert.throws(() => mergeJsonMcpConfig('[]', 'mcpServers', 'chrome-devtools', { command: 'npx' }), /JSON object/);
});

test('install: mergeGooseYaml inserts chrome-devtools cleanly and stays idempotent', () => {
  const base = 'GOOSE_MODEL: qwen\nextensions:\n  fetch:\n    enabled: true\n';
  const once = mergeGooseYaml(base, 'http://127.0.0.1:9222');
  assert.match(once, /chrome-devtools:/);
  assert.match(once, /--browserUrl=http:\/\/127\.0\.0\.1:9222/);
  assert.match(once, /fetch:/);
  const twice = mergeGooseYaml(once, 'http://127.0.0.1:9222');
  assert.equal(twice, once);
});

test('install: dry-run makes zero filesystem writes', () => {
  const home = mkdtempSync(join(tmpdir(), 'tekton-dry-'));
  mkdirSync(join(home, '.gemini'), { recursive: true });
  const summary = runInstall({ home, withBrowserMcp: true, dryRun: true });
  assert.equal(summary.dryRun, true);
  assert.equal(summary.skillsPath, '~/.agents/skills/tekton');
  assert.equal(existsSync(join(home, '.agents', 'skills', 'tekton')), false);
  assert.equal(existsSync(join(home, '.gemini', 'config', 'mcp_config.json')), false);
});

test('install: creates .bak backup on overwrite, preserves .bak on rerun, and leaves corrupted JSON untouched', () => {
  const home = mkdtempSync(join(tmpdir(), 'tekton-bak-'));
  const cfgPath = join(home, '.gemini', 'config', 'mcp_config.json');
  mkdirSync(join(home, '.gemini', 'config'), { recursive: true });
  const initial = JSON.stringify({ mcpServers: { custom: { command: 'node' } } }, null, 2);
  writeFileSync(cfgPath, initial);

  const first = runInstall({ home, withBrowserMcp: true, clients: ['antigravity'] });
  assert.equal(first.clients[0].status, 'updated');
  assert.equal(first.clients[0].backedUp, true);
  assert.equal(readFileSync(`${cfgPath}.bak`, 'utf8'), initial);
  const updated = JSON.parse(readFileSync(cfgPath, 'utf8'));
  assert.equal(updated.mcpServers.custom.command, 'node');
  assert.ok(updated.mcpServers['chrome-devtools']);

  const dryRerun = runInstall({ home, withBrowserMcp: true, clients: ['antigravity'], dryRun: true });
  assert.equal(dryRerun.clients[0].status, 'unchanged');
  assert.equal(dryRerun.clients[0].backedUp, false);

  const rerun = runInstall({ home, withBrowserMcp: true, clients: ['antigravity'] });
  assert.equal(rerun.clients[0].status, 'unchanged');
  assert.equal(rerun.clients[0].backedUp, false);
  assert.equal(readFileSync(`${cfgPath}.bak`, 'utf8'), initial);

  writeFileSync(cfgPath, '{ invalid json');
  assert.throws(() => runInstall({ home, withBrowserMcp: true, clients: ['antigravity'] }));
  assert.equal(readFileSync(cfgPath, 'utf8'), '{ invalid json');
});

test('install: wires all 5 MCP desktop hosts cleanly and scores 100 on browser_mcp_ready', async () => {
  const home = mkdtempSync(join(tmpdir(), 'tekton-full-'));
  const repo = mkdtempSync(join(tmpdir(), 'tekton-repo-'));
  writeFileSync(join(repo, 'AGENTS.md'), '# Agents\n\nFollow rules.\n');
  mkdirSync(join(repo, 'plugin', 'skills', 'plan'), { recursive: true });
  writeFileSync(join(repo, 'plugin', 'skills', 'plan', 'SKILL.md'), '---\nname: plan\ndescription: Short plan skill.\n---\n');

  const summary = runInstall({
    home,
    platform: 'darwin',
    withBrowserMcp: true,
    clients: ['antigravity', 'claude-desktop', 'opencode', 'zed', 'goose'],
  });
  assert.equal(summary.clients.filter((c) => c.status === 'updated').length, 5);
  assert.equal(summary.skillsPath, '~/.agents/skills/tekton');
  assert.equal(summary.legacySkillsPath, null);
  assert.equal(existsSync(join(home, '.agents', 'skills', 'tekton', 'AGENTS.md')), true);

  const openCode = JSON.parse(readFileSync(join(home, '.config', 'opencode', 'opencode.json'), 'utf8'));
  assert.ok(Array.isArray(openCode.mcp['chrome-devtools'].command));
  const zed = JSON.parse(readFileSync(join(home, '.config', 'zed', 'settings.json'), 'utf8'));
  assert.equal(zed.context_servers['chrome-devtools'].command.path, 'npx');

  const metrics = await collect({ root: repo, mode: 'local', home });
  assert.equal(metrics['desktop_clients.browser_mcp_ready'].value, 100);
  assert.equal(metrics['desktop_clients.browser_mcp_ready'].detail.length, 5);
});

test('install: mergeGooseYaml keeps 2-space extension indent under multi-level blocks and passes Goose:ok', async () => {
  const multi = [
    'extensions:',
    '  computercontroller:',
    '    enabled: false',
    '  tutorial:',
    '    enabled: false',
    '    type: builtin',
    'GOOSE_TELEMETRY_ENABLED: false',
    '',
  ].join('\n');

  const once = mergeGooseYaml(multi, 'http://127.0.0.1:9222');
  assert.match(once, /\n {2}chrome-devtools:\n {4}type: stdio\n/);
  assert.doesNotMatch(once, /\n {4}chrome-devtools:/);
  assert.equal(mergeGooseYaml(once, 'http://127.0.0.1:9222'), once);

  const home = mkdtempSync(join(tmpdir(), 'tekton-goose-multi-'));
  const repo = mkdtempSync(join(tmpdir(), 'tekton-goose-repo-'));
  writeFileSync(join(repo, 'AGENTS.md'), '# Agents\n\nFollow rules.\n');
  mkdirSync(join(repo, 'plugin', 'skills', 'plan'), { recursive: true });
  writeFileSync(join(repo, 'plugin', 'skills', 'plan', 'SKILL.md'), '---\nname: plan\ndescription: Short plan skill.\n---\n');
  mkdirSync(join(home, '.config', 'goose'), { recursive: true });
  writeFileSync(join(home, '.config', 'goose', 'config.yaml'), multi);

  runInstall({ home, platform: 'darwin', withBrowserMcp: true, clients: ['goose'] });
  const metrics = await collect({ root: repo, mode: 'local', home });
  assert.equal(metrics['desktop_clients.browser_mcp_ready'].value, 100);
  assert.deepEqual(metrics['desktop_clients.browser_mcp_ready'].detail, ['Goose:ok']);
});

test('install: installs into ~/.agents/skills/tekton and reports legacy ~/.agents/skills/codysseus untouched', () => {
  const home = mkdtempSync(join(tmpdir(), 'tekton-legacy-'));
  const legacyDir = join(home, '.agents', 'skills', 'codysseus');
  mkdirSync(legacyDir, { recursive: true });
  writeFileSync(join(legacyDir, 'AGENTS.md'), '# Legacy\n');

  const summary = runInstall({ home });
  assert.equal(summary.skillsPath, '~/.agents/skills/tekton');
  assert.equal(summary.legacySkillsPath, '~/.agents/skills/codysseus');
  assert.equal(existsSync(join(home, '.agents', 'skills', 'tekton', 'AGENTS.md')), true);
  assert.equal(readFileSync(join(legacyDir, 'AGENTS.md'), 'utf8'), '# Legacy\n');
});
