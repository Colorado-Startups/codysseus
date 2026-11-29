import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import worker from '../site/worker.mjs';

const makeEnv = () => ({
  QUALITY_URL: 'https://soulcraft-org.github.io/codysseus/',
  ASSETS: {
    async fetch(req) {
      const u = new URL(req.url);
      return new Response(`ASSET:${u.pathname}`, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    },
  },
});

test('site worker: redirects www.codysseus.dev and www.codysseus.app to apex with 301', async () => {
  for (const host of ['www.codysseus.dev', 'www.codysseus.app']) {
    const res = await worker.fetch(new Request(`https://${host}/command-center.html?x=1`), makeEnv());
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), `https://${host.slice(4)}/command-center.html?x=1`);
  }
});

test('site worker: /healthz returns JSON with security headers', async () => {
  const res = await worker.fetch(new Request('https://codysseus.dev/healthz'), makeEnv());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(res.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, 'codysseus-site');
});

test('site worker: /quality, /process, and /github redirect cleanly', async () => {
  const q = await worker.fetch(new Request('https://codysseus.dev/quality'), makeEnv());
  assert.equal(q.status, 302);
  assert.equal(q.headers.get('location'), 'https://soulcraft-org.github.io/codysseus/');

  const p = await worker.fetch(new Request('https://codysseus.dev/process'), makeEnv());
  assert.equal(p.status, 302);
  assert.equal(p.headers.get('location'), 'https://soulcraft-org.github.io/codysseus/process.html');

  const g = await worker.fetch(new Request('https://codysseus.dev/github'), makeEnv());
  assert.equal(g.status, 302);
  assert.equal(g.headers.get('location'), 'https://github.com/SoulCraft-Org/codysseus');
});

test('site worker: codysseus.app root serves /command-center.html and codysseus.dev serves static root', async () => {
  const appRes = await worker.fetch(new Request('https://codysseus.app/'), makeEnv());
  assert.equal(appRes.status, 200);
  assert.equal(await appRes.text(), 'ASSET:/command-center.html');
  assert.equal(appRes.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');

  const devRes = await worker.fetch(new Request('https://codysseus.dev/'), makeEnv());
  assert.equal(devRes.status, 200);
  assert.equal(await devRes.text(), 'ASSET:/');
});

test('site deploy workflow: verifies bundle cleanly and guards production deploy on secrets', () => {
  const wf = readFileSync(new URL('../.github/workflows/deploy-site.yml', import.meta.url), 'utf8');
  assert.ok(!wf.includes('\u2014'), 'no em dash');
  assert.match(wf, /^permissions:\n  contents: read/m);
  assert.match(wf, /cancel-in-progress:\s*\$\{\{\s*github\.event_name == 'pull_request'\s*\}\}/);
  assert.match(wf, /actions\/checkout@[0-9a-f]{40}\s+#\s+v\d+\.\d+\.\d+/);
  assert.match(wf, /actions\/setup-node@[0-9a-f]{40}\s+#\s+v\d+\.\d+\.\d+/);
  assert.match(wf, /cloudflare\/wrangler-action@[0-9a-f]{40}\s+#\s+v4\.1\.3/);
  assert.match(wf, /workingDirectory:\s*site/);
  assert.match(wf, /wranglerVersion:\s*"4\.\d+\.\d+"/);
  assert.match(wf, /if:\s*github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/main'/);
  assert.match(wf, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(wf, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
  assert.doesNotMatch(wf, /"account_id":|\b[0-9a-f]{32}\b/);
});

test('public quickstart site exposes v2.0.0 cross-platform installer, deploy button, and clean copy', () => {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  assert.ok(!html.includes('\u2014'), 'no em dash in docs/index.html');
  assert.match(html, /tools\/install\.mjs --with-browser-mcp/);
  assert.match(
    html,
    /https:\/\/deploy\.workers\.cloudflare\.com\/\?url=https:\/\/github\.com\/SoulCraft-Org\/codysseus\/tree\/main\/site/,
  );
  assert.match(html, /https:\/\/github\.com\/SoulCraft-Org\/codysseus\/releases\/tag\/v2\.0\.0/);
  for (const client of ['antigravity', 'opencode', 'zed', 'goose', 'ollama', 'claude-desktop']) {
    assert.ok(html.includes(client), `missing client quickstart for ${client}`);
  }
});
