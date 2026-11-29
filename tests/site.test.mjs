import assert from 'node:assert/strict';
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
