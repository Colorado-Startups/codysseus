import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { enhancePages, FX_CSS, FX_JS, injectHtml } from '../quality/enhance-pages.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'enhance-pages-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

test('enhancePages: injects 3D/motion assets into dist HTML idempotently without secrets or em dashes', () => {
  const dist = join(tmp, 'dist');
  const assets = join(tmp, 'assets');
  mkdirSync(dist, { recursive: true });
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(assets, 'codysseus-hero.png'), 'png');
  writeFileSync(join(assets, 'codysseus-icon.png'), 'png');
  writeFileSync(join(assets, 'codysseus-hero-loop.mp4'), 'mp4');
  writeFileSync(join(dist, 'index.html'), '<!doctype html><html><head><title>Quality</title></head><body><main></main></body></html>');
  writeFileSync(join(dist, 'process.html'), '<!doctype html><html><head><title>Process</title></head><body><main></main></body></html>');
  const run = join(tmp, 'latest.json');
  writeFileSync(run, JSON.stringify({ score: 94.6, metrics: { a: { value: 100 }, b: { could_not_check: 'x' } } }));

  const first = enhancePages({ dist, assets, runFile: run });
  assert.equal(first.updated, 2);
  assert.ok(existsSync(join(dist, 'codysseus-fx.css')));
  assert.ok(existsSync(join(dist, 'codysseus-fx.js')));
  assert.ok(existsSync(join(dist, 'codysseus-hero-loop.mp4')));

  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  assert.match(html, /codysseus-fx\.js/);
  assert.match(html, /"measured":1,"total":2,"master":95/);
  assert.equal(injectHtml(html, { master: 95 }).match(/<!-- codysseus-fx -->/g).length, 1);
  assert.ok(!FX_CSS.includes('—') && !FX_JS.includes('—'), 'no em dashes');
  assert.ok(!/\/Users\/|@gmail\.com|@outlook\.com/.test(FX_JS + FX_CSS), 'no private paths or emails');
});
