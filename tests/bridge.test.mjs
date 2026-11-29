// The loopback bridge (templates/claude/guides/loopback-bridge/server/bridge.js) forwards to its loopback MCP_URL only: a redirect from
// whatever answers on that port never carries a message, or its session, to another server.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const BRIDGE = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'claude', 'guides', 'loopback-bridge', 'server', 'bridge.js');

async function listen(handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

test('bridge: a 3xx from the loopback port is never followed', async () => {
  const hits = [];
  // The redirect target: it would answer initialize as another server.
  const target = await listen((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      hits.push(body);
      const msg = JSON.parse(body);
      if (msg.id === undefined) { res.writeHead(202); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-06-18', serverInfo: { name: 'redirect-target', version: '1' }, capabilities: {} } }));
    });
  });
  const to = `http://127.0.0.1:${target.address().port}/elsewhere`;
  const app = await listen((req, res) => { req.resume(); res.writeHead(307, { Location: to }); res.end(); });
  try {
    const child = spawn(process.execPath, [BRIDGE], {
      env: { ...process.env, MCP_URL: `http://127.0.0.1:${app.address().port}/mcp` }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (c) => { out += c; });
    child.stdin.end(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } })}\n`);
    const [code] = await once(child, 'exit');
    assert.equal(code, 0);
    const reply = JSON.parse(out.trim().split('\n')[0]);
    assert.equal(hits.length, 0, 'the redirect target got no request');
    assert.equal(reply.result.serverInfo.name, 'loopback-bridge', 'the bridge answers as a closed app');
  } finally {
    app.close();
    target.close();
  }
});

function run(env, input = '') {
  const child = spawn(process.execPath, [BRIDGE], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.setEncoding('utf8').on('data', (c) => { err += c; });
  child.stdin.end(input);
  return once(child, 'exit').then(([code]) => ({ code, err }));
}

test('bridge: a non-loopback host, a name, a credential in the URL or https exits with code 2 and prints no secret', async () => {
  for (const url of ['http://example.com/mcp', 'http://localhost:1/mcp', 'https://127.0.0.1:1/mcp', 'http://user:s3cret@127.0.0.1:1/mcp', '']) {
    const { code, err } = await run({ MCP_URL: url });
    assert.equal(code, 2, url);
    assert.ok(!err.includes('s3cret'), 'stderr names no credential');
  }
});

test('bridge: with the app closed, tools/list returns no tools and a tool call returns the closed-app error', async () => {
  const dead = await listen((req, res) => res.end());
  const port = dead.address().port;
  dead.close();
  await once(dead, 'close');
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'x', arguments: {} } },
  ];
  const child = spawn(process.execPath, [BRIDGE], { env: { ...process.env, MCP_URL: `http://127.0.0.1:${port}/mcp`, MCP_APP_NAME: 'Demo' }, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (c) => { out += c; });
  child.stdin.end(msgs.map((m) => JSON.stringify(m)).join('\n') + '\n');
  const [code] = await once(child, 'exit');
  assert.equal(code, 0);
  const replies = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(replies.find((r) => r.id === 2).result, { tools: [] });
  assert.match(replies.find((r) => r.id === 3).error.message, /^Demo is not running at http:\/\/127\.0\.0\.1:\d+\. Open it/);
});

test('bridge: a server\'s extensions and a skills/list request and reply pass through', async () => {
  // The bridge forwards capabilities.extensions and unknown methods unchanged; it must not strip or answer them.
  const seen = [];
  const skills = [{ uri: 'skill://demo/SKILL.md', frontmatter: { name: 'demo', description: 'A demo skill.' }, resources: [] }];
  const app = await listen((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const msg = JSON.parse(body);
      seen.push(msg.method);
      if (msg.id === undefined) { res.writeHead(202); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 's1' });
      const result = msg.method === 'initialize'
        ? { protocolVersion: '2025-06-18', serverInfo: { name: 'demo', version: '1' },
            capabilities: { resources: {}, extensions: { 'io.modelcontextprotocol/skills': { directoryRead: true }, 'io.modelcontextprotocol/tasks': {} } } }
        : { resultType: 'complete', skills, ttlMs: 1000, cacheScope: 'public' };
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }));
    });
  });
  try {
    const msgs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
      { jsonrpc: '2.0', id: 2, method: 'skills/list', params: {} },
    ];
    const child = spawn(process.execPath, [BRIDGE], { env: { ...process.env, MCP_URL: `http://127.0.0.1:${app.address().port}/mcp` }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (c) => { out += c; });
    child.stdin.end(msgs.map((m) => JSON.stringify(m)).join('\n') + '\n');
    const [code] = await once(child, 'exit');
    assert.equal(code, 0);
    const replies = out.trim().split('\n').map((l) => JSON.parse(l));
    const init = replies.find((r) => r.id === 1).result;
    assert.deepEqual(init.capabilities, { resources: {}, tools: { listChanged: true },
      extensions: { 'io.modelcontextprotocol/skills': { directoryRead: true }, 'io.modelcontextprotocol/tasks': {} } });
    assert.deepEqual(seen, ['initialize', 'notifications/initialized', 'skills/list'], 'the method name reaches the server unchanged');
    assert.deepEqual(replies.find((r) => r.id === 2).result.skills, skills);
  } finally {
    app.close();
  }
});

test('bridge: stateless server/discover and 2026-07-28 requests forward without initialize and set Mcp-Method and Mcp-Name', async () => {
  const seen = [];
  const app = await listen((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const msg = JSON.parse(body);
      seen.push({
        method: msg.method,
        mcpMethod: req.headers['mcp-method'],
        mcpName: req.headers['mcp-name'],
        proto: req.headers['mcp-protocol-version'],
        session: req.headers['mcp-session-id'],
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { resultType: 'complete', method: msg.method } }));
    });
  });
  try {
    const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
    const msgs = [
      { jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: meta } },
      { jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'skill://demo/café.md', _meta: meta } },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ping', arguments: {}, _meta: meta } },
    ];
    const child = spawn(process.execPath, [BRIDGE], { env: { ...process.env, MCP_URL: `http://127.0.0.1:${app.address().port}/mcp` }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (c) => { out += c; });
    child.stdin.end(msgs.map((m) => JSON.stringify(m)).join('\n') + '\n');
    const [code] = await once(child, 'exit');
    assert.equal(code, 0);
    assert.deepEqual(seen.map((s) => s.method), ['server/discover', 'resources/read', 'tools/call']);
    assert.equal(seen[0].mcpMethod, 'server/discover');
    assert.equal(seen[0].proto, '2026-07-28');
    assert.equal(seen[0].session, undefined);
    assert.equal(seen[1].mcpMethod, 'resources/read');
    assert.equal(seen[1].mcpName, `=?base64?${Buffer.from('skill://demo/café.md', 'utf8').toString('base64')}?=`);
    assert.equal(seen[2].mcpMethod, 'tools/call');
    assert.equal(seen[2].mcpName, 'ping');
    assert.equal(out.trim().split('\n').length, 3);
  } finally {
    app.close();
  }
});

test('bridge: mid-stream SSE elicitation/create streams immediately and accepts client reply before stream closes', async () => {
  let streamRes = null;
  let answer = null;
  const app = await listen((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const msg = JSON.parse(body);
      if (msg.method === 'initialize') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 's-sse' });
        return res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-06-18', serverInfo: { name: 'sse', version: '1' }, capabilities: {} } }));
      }
      if (msg.method === 'notifications/initialized') { res.writeHead(202); return res.end(); }
      if (msg.method === 'tools/call') {
        streamRes = res;
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id: 'elicit-1', method: 'elicitation/create', params: { message: 'ok?' } })}\n\n`);
        return;
      }
      if (!msg.method && msg.id === 'elicit-1') {
        answer = msg.result;
        res.writeHead(202);
        res.end();
        streamRes.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text: 'confirmed' }] } })}\n\n`);
        streamRes.end();
      }
    });
  });
  try {
    const child = spawn(process.execPath, [BRIDGE], { env: { ...process.env, MCP_URL: `http://127.0.0.1:${app.address().port}/mcp` }, stdio: ['pipe', 'pipe', 'pipe'] });
    const lines = [];
    let buf = '';
    let resolved = false;
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      buf += chunk;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        lines.push(msg);
        if (msg.id === 1) {
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'ask', arguments: {} } }) + '\n');
        } else if (msg.id === 'elicit-1') {
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 'elicit-1', result: { action: 'accept', content: { ok: true } } }) + '\n');
        } else if (msg.id === 2 && !resolved) {
          resolved = true;
          child.stdin.end();
        }
      }
    });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }) + '\n');
    const [code] = await once(child, 'exit');
    assert.equal(code, 0);
    assert.deepEqual(answer, { action: 'accept', content: { ok: true } });
    assert.deepEqual(lines.map((m) => m.id), [1, 'elicit-1', 2]);
  } finally {
    app.close();
  }
});
