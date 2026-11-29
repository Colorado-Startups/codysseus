#!/usr/bin/env node
// Stdio <-> Streamable HTTP bridge for an MCP server that listens only on this computer (loopback).
// It is packaged as a desktop extension (manifest.json); which desktop sessions see an installed extension is in guides/claude-desktop-mcp/loopback.md.
// No dependencies: Node 18+ fetch only. Never forwards to a host that is not a loopback address, and never follows a redirect.
// It holds no secret: it sends no auth header and writes only fixed messages to stderr.
//
// Settings come from the manifest's mcp_config.env:
//   MCP_URL       the app's MCP endpoint, such as http://127.0.0.1:<port>/mcp (required)
//   MCP_APP_NAME  the app's name, used in the closed-app message (optional)
//
// If the app behind MCP_URL is closed, the bridge still starts. It answers tools/list with no tools,
// polls every 5 s, and sends notifications/tools/list_changed once the app opens.
// It forwards requests and their replies only: it does not hold the server's own notification stream open.
"use strict";

// Literal loopback addresses only: a name such as "localhost" is resolved by the system, so it is not trusted here.
const LOOPBACK = ["127.0.0.1", "[::1]"];
let URL_;
try { URL_ = new URL(process.env.MCP_URL || ""); } catch {
  process.stderr.write("set MCP_URL to the app's loopback MCP endpoint, such as http://127.0.0.1:<port>/mcp\n");
  process.exit(2);
}
if (URL_.protocol !== "http:" || URL_.username || URL_.password) {
  process.stderr.write("refusing MCP_URL: use plain http: with no credentials in the URL\n");
  process.exit(2);
}
if (!LOOPBACK.includes(URL_.hostname)) {
  process.stderr.write(`refusing non-loopback MCP_URL host ${URL_.hostname}\n`);
  process.exit(2);
}
const APP = process.env.MCP_APP_NAME || "The app";

let session = null;        // Mcp-Session-Id from the upstream server
let protocol = null;       // negotiated MCP-Protocol-Version
let clientInit = null;     // the client's initialize request, replayed after the app restarts
let stateless = false;     // true once a 2026-07-28 stateless call (such as server/discover) runs
let ready = false;
let poll = null;

const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
const closedError = (id) => send({ jsonrpc: "2.0", id, error: { code: -32000,
  message: `${APP} is not running at ${URL_.origin}. Open it, then try again.` } });
const encodeHeaderValue = (v) =>
  /^[\x20-\x7e]*$/.test(v) ? v : `=?base64?${Buffer.from(v, "utf8").toString("base64")}?=`;

async function readSSE(stream, onMsg) {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let buf = "", data = [];
  const flush = () => {
    if (!data.length) return;
    const payload = data.join("\n").trim();
    data = [];
    if (payload) onMsg(JSON.parse(payload));
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, "");
      buf = buf.slice(nl + 1);
      if (line === "") flush();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
  }
  buf += dec.decode();
  for (const raw of buf.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (line === "") flush();
    else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  flush();
}

async function post(msg, onMsg) {
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  if (session && !stateless) headers["Mcp-Session-Id"] = session;
  const reqProtocol = msg.params?._meta?.["io.modelcontextprotocol/protocolVersion"] || protocol;
  if (reqProtocol) headers["MCP-Protocol-Version"] = reqProtocol;
  if (typeof msg.method === "string") {
    headers["Mcp-Method"] = msg.method;
    const target = typeof msg.params?.name === "string"
      ? msg.params.name
      : typeof msg.params?.uri === "string"
        ? msg.params.uri
        : null;
    if (target !== null) headers["Mcp-Name"] = encodeHeaderValue(target);
  }
  // redirect: "error": a 3xx from the loopback port never sends the session or a message to another host.
  const res = await fetch(URL_, { method: "POST", headers, body: JSON.stringify(msg), redirect: "error" });
  if (!stateless && res.headers.get("mcp-session-id")) session = res.headers.get("mcp-session-id");
  if (res.status === 202) return [];
  if (res.status === 404 && session) { const e = new Error("session expired"); e.expired = true; throw e; }
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("text/event-stream") && res.body) {
    const replies = [];
    await readSSE(res.body, (item) => {
      for (const m of [].concat(item)) {
        replies.push(m);
        if (onMsg) onMsg(m);
      }
    });
    return replies;
  }
  const body = await res.text();
  if (!res.ok) {
    if (ct.includes("application/json")) {
      try {
        const parsed = [].concat(JSON.parse(body));
        if (parsed.some((m) => m && m.jsonrpc === "2.0")) {
          if (onMsg) for (const m of parsed) onMsg(m);
          return parsed;
        }
      } catch {}
    }
    throw new Error(`HTTP ${res.status}`);
  }
  const replies = [].concat(JSON.parse(body));
  if (onMsg) for (const m of replies) onMsg(m);
  return replies;
}

// Opens an upstream session with the client's own initialize params. Returns the initialize result.
async function connect() {
  session = null; protocol = null;
  const [reply] = await post({ ...clientInit, id: "bridge-init" });
  if (!reply || reply.error) throw new Error("initialize failed");
  protocol = reply.result.protocolVersion;
  await post({ jsonrpc: "2.0", method: "notifications/initialized" });
  ready = true;
  if (poll) { clearInterval(poll); poll = null; }
  return reply.result;
}

function startPolling() {
  ready = false;
  if (poll || !clientInit || stateless) return;
  poll = setInterval(async () => {
    try { await connect(); send({ jsonrpc: "2.0", method: "notifications/tools/list_changed" }); } catch {}
  }, 5000);
}

async function forward(msg, retried = false) {
  try {
    await post(msg, send);
  } catch (e) {
    if (e.expired && !retried && clientInit) {   // the app restarted: new session, same request
      try { await connect(); return forward(msg, true); } catch {}
    }
    startPolling();
    if (msg.id !== undefined && msg.method) closedError(msg.id);
  }
}

async function handle(msg) {
  if (msg.method === "initialize") {
    stateless = false;
    clientInit = msg;
    let result;
    try { result = await connect(); } catch {
      startPolling();
      result = { protocolVersion: msg.params.protocolVersion, serverInfo: { name: "loopback-bridge", version: "1.0.0" },
        capabilities: {}, instructions: `${APP} is closed. Its tools appear when it opens.` };
    }
    result.capabilities = { ...result.capabilities, tools: { ...(result.capabilities.tools || {}), listChanged: true } };
    return send({ jsonrpc: "2.0", id: msg.id, result });
  }
  const reqProto = msg.params?._meta?.["io.modelcontextprotocol/protocolVersion"];
  if (msg.method === "server/discover" || (reqProto && !clientInit)) {
    stateless = true;
    session = null;
    if (reqProto) protocol = reqProto;
    ready = true;
    return forward(msg);
  }
  if (!ready && !stateless) {
    if (msg.method === "tools/list") return send({ jsonrpc: "2.0", id: msg.id, result: { tools: [] } });
    if (msg.id !== undefined && msg.method && clientInit) {
      try { await connect(); } catch { return closedError(msg.id); }
    } else if (msg.id !== undefined && msg.method) {
      return forward(msg);
    } else return;                               // drop notifications until the app is up
  }
  return forward(msg);
}

// One JSON-RPC message per line on stdin. Client requests run in order; client answers and cancellations run concurrently so open streams never stall.
let buffer = "", chain = Promise.resolve();
const inflight = new Set();
const track = (p) => { inflight.add(p); p.finally(() => inflight.delete(p)); return p; };
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let i;
  while ((i = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, i).trim(); buffer = buffer.slice(i + 1);
    if (!line) continue;
    let msg; try { msg = JSON.parse(line); } catch { continue; }
    if (typeof msg.method !== "string" || msg.method === "notifications/cancelled") {
      track(forward(msg));
    } else {
      chain = chain.then(() => track(handle(msg)));
    }
  }
});
process.stdin.on("end", () => chain.then(() => Promise.allSettled([...inflight])).then(() => process.exit(0)));
