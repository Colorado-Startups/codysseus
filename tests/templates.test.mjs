// The Claude templates and this repo's own copies: each file in templates/claude/ that the repo uses sits at the
// root byte for byte, so the repo runs what it ships.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const COPIES = ['.claude/settings.json', '.claude/skills/bump-pins/SKILL.md'];

test('templates: each root copy matches templates/claude byte for byte', () => {
  for (const file of COPIES) assert.equal(readFileSync(file, 'utf8'), readFileSync(`templates/claude/${file}`, 'utf8'), file);
});

test('templates: the settings template parses and denies the credential paths', () => {
  const deny = JSON.parse(readFileSync('templates/claude/.claude/settings.json', 'utf8')).permissions.deny;
  for (const rule of ['Read(./.env)', 'Read(./.env.*)', 'Read(./**/*.pem)', 'Read(./**/*.key)', 'Read(~/.ssh/**)']) assert.ok(deny.includes(rule), rule);
});

test('templates: the settings template enables codysseus without forced Anthropic-only plugin lock-in', () => {
  const settings = JSON.parse(readFileSync('templates/claude/.claude/settings.json', 'utf8'));
  const ids = Object.keys(settings.enabledPlugins);
  assert.ok(ids.length > 0, 'enabledPlugins is empty');
  assert.equal(settings.enabledPlugins['codysseus@codysseus'], true, 'codysseus@codysseus is enabled');
  assert.ok(!ids.some((id) => id.endsWith('@claude-plugins-official')), 'no forced Anthropic-only plugin lock-in');
  assert.equal(settings.extraKnownMarketplaces?.codysseus?.source?.repo, 'SoulCraft-Org/codysseus');
  // A third-party marketplace does not auto-update unless its entry says so (code.claude.com/docs/en/discover-plugins, read 2026-11-27).
  assert.equal(settings.extraKnownMarketplaces?.codysseus?.autoUpdate, true, 'the codysseus marketplace auto-updates');
});

// A Bash rule matches the whole command text, and each * matches any text, empty included
// (code.claude.com/docs/en/permissions; checked with claude -p on echo, 2026-11-15). These rules
// end in no ' *', so the docs' bare-command case for a trailing ' *' does not arise.
const denies = (rules, cmd) => rules.some((rule) => {
  const m = /^Bash\((.*)\)$/s.exec(rule);
  return m !== null && new RegExp(`^${m[1].split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 's').test(cmd);
});

test('templates: the one-way-door deny rules catch each common spelling and leave everyday commands alone', () => {
  const deny = JSON.parse(readFileSync('templates/claude/.claude/settings.json', 'utf8')).permissions.deny;
  const doors = ['rm -rf ~', 'rm -rf ~/', 'rm -fr ~', 'rm -fr ~/', 'rm -r -f ~', 'rm -rf ~ /tmp/x', 'rm -rf $HOME', 'rm -rf $HOME/', 'rm -rf $HOME /tmp/x', 'rm -rf "$HOME"', 'rm -rf "$HOME" x',
    'git push --force', 'git push --force origin main', 'git push origin main --force', 'git push --force-with-lease origin x',
    'git push -f origin x', 'git push origin x -f', 'git reset --hard', 'git reset --hard origin/main', 'git reset HEAD~1 --hard'];
  for (const cmd of doors) assert.ok(denies(deny, cmd), cmd);
  for (const cmd of ['rm -rf build/', 'rm -rf ~/proj/build', 'rm -rf ~/.cache/x', 'rm -fr ~/Downloads/old', 'git push origin main', 'git push -u origin claude/fix-force', 'git push --follow-tags', 'git reset --soft HEAD~1']) assert.ok(!denies(deny, cmd), cmd);
});

test('templates: the Code Project template links its agents, and the explorer agent grants only read tools and names a model', () => {
  const readme = readFileSync('templates/claude/code-project/README.md', 'utf8');
  for (const name of ['explorer']) {
    assert.ok(readme.includes(`agents/${name}.md`), `${name} is linked`);
    const text = readFileSync(`templates/claude/code-project/agents/${name}.md`, 'utf8');
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
    assert.match(front, new RegExp(`^name: ${name}$`, 'm'));
    assert.match(front, /^description: .+/m);
    assert.match(front, /^model: (haiku|sonnet)$/m);
    assert.match(front, /^tools: Read, Grep, Glob$/m, `${name} tools`);
    assert.doesNotMatch(front, /^tools:.*\b(Edit|Write|Bash)\b/m, `${name} must not edit or run commands`);
  }
});

test('templates: the Code Project template carries no em dash and links Git Crafter instead of copying it', () => {
  const readme = readFileSync('templates/claude/code-project/README.md', 'utf8');
  assert.ok(!readme.includes('\u2014'), 'em dash');
  assert.match(readme, /SoulCraft-Org\/git-crafter\/(tree|blob)\/main\/templates\/projects/);
});

test('templates: pages.html draws page-index.json, the one page list, and readings stay out of git', () => {
  const html = readFileSync('templates/claude/code-project/pages.html', 'utf8');
  assert.match(html, /load\('page-index\.json'\)/);
  assert.match(html, /targets\/code-project-tabs\.json/);
  assert.ok(!html.includes('\u2014'), 'em dash');
  assert.ok(!existsSync('templates/claude/code-project/pages.json'), 'a second page list');
  assert.match(readFileSync('.gitignore', 'utf8'), /^readings\.json$/m);
});

test('templates: pages-build-only.yml builds Quality and Process pages as unzipped artifacts without deploying', () => {
  const wf = readFileSync('templates/claude/guides/ci/pages-build-only.yml', 'utf8');
  assert.ok(!wf.includes('\u2014'), 'em dash');
  assert.match(wf, /SoulCraft-Org\/git-crafter\/actions\/pages@[0-9a-f]{40}\s+#\s+v7\.2\.0/);
  assert.match(wf, /actions\/checkout@[0-9a-f]{40}\s+#\s+v\d+\.\d+\.\d+/);
  assert.match(wf, /actions\/setup-node@[0-9a-f]{40}\s+#\s+v\d+\.\d+\.\d+/);
  assert.match(wf, /actions\/upload-artifact@[0-9a-f]{40}\s+#\s+v7\.\d+\.\d+/);
  assert.match(wf, /path:\s*quality\/dist\/index\.html/);
  assert.match(wf, /path:\s*quality\/dist\/process\.html/);
  assert.equal((wf.match(/^\s+archive:\s*false$/gm) ?? []).length, 2, 'two unzipped artifact uploads');
  assert.equal((wf.match(/^\s+retention-days:\s*7$/gm) ?? []).length, 2, 'two 7-day retention settings');
  assert.doesNotMatch(wf, /deploy-pages|upload-pages-artifact|pages:\s*write/);
});

test('templates: universal browser MCP guide and starter templates cover 4 browsers and 6 desktop clients safely', () => {
  const guide = readFileSync('templates/claude/guides/browser-mcp.md', 'utf8');
  assert.ok(!guide.includes('\u2014'), 'no em dash in guide');
  for (const term of ['Chrome', 'Brave', 'Edge', 'Safari', 'Antigravity', 'Claude Desktop', 'OpenCode', 'Zed', 'Goose', 'Ollama', 'safaridriver', '127.0.0.1:9222']) {
    assert.ok(guide.includes(term), `guide covers ${term}`);
  }
  const agy = JSON.parse(readFileSync('templates/claude/guides/browser-mcp/antigravity.mcp.json', 'utf8'));
  assert.deepEqual(agy.mcpServers['chrome-devtools'], {
    command: 'npx',
    args: ['-y', 'chrome-devtools-mcp@latest', '--autoConnect'],
  });
  const cdp = JSON.parse(readFileSync('templates/claude/guides/browser-mcp/chromium-cdp.mcp.json', 'utf8'));
  assert.deepEqual(cdp.mcpServers['chrome-devtools'], {
    command: 'npx',
    args: ['-y', 'chrome-devtools-mcp@latest', '--browserUrl=http://127.0.0.1:9222'],
  });
});
