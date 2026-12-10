// StockPilot demo web server — serves the single-page chat frontend and
// proxies to the real agent CLI (no mock data: every number comes from the
// live Coinbase API + Base Sepolia contracts via src/agent.ts).
// Run: node web/server.mjs   →  http://127.0.0.1:8787
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, "..");
const TSX = path.join(APP_ROOT, "node_modules", ".bin", "tsx");
const AGENT = path.join(APP_ROOT, "src", "agent.ts");
const PORT = Number(process.env.STOCKPILOT_PORT || 8787);

function runAgent(args, timeoutMs) {
  return new Promise((resolve) => {
    execFile(TSX, [AGENT, ...args], { cwd: APP_ROOT, timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, output: stdout, error: err ? (stderr || err.message) : "" });
    });
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      try { resolve(JSON.parse(body || "{}")); } catch { resolve({}); }
    });
  });
}

const TX_RE = /0x[0-9a-fA-F]{64}/g;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  try {
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(fs.readFileSync(path.join(__dirname, "index.html"), "utf8"));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/contracts") {
      const dep = JSON.parse(fs.readFileSync(path.join(APP_ROOT, "deployments.json"), "utf8"));
      sendJson(res, 200, dep);
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/attestations") {
      const r2 = await new Promise((resolve) => {
        execFile(TSX, [path.join(APP_ROOT, "src", "attestations.ts")], { cwd: APP_ROOT, timeout: 90000, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
          resolve({ ok: !err, output: stdout, error: err ? (stderr || err.message) : "" });
        });
      });
      if (!r2.ok) return sendJson(res, 500, { error: r2.error || r2.output });
      return sendJson(res, 200, JSON.parse(r2.output));
    }
    if (req.method === "GET" && url.pathname === "/api/portfolio") {
      const addr = url.searchParams.get("address") || "0x0282668a5219d731e70E4FBc52C116C710675180";
      const r = await runAgent(["portfolio", addr, "--json"], 90000);
      if (!r.ok) return sendJson(res, 500, { error: r.error || r.output });
      return sendJson(res, 200, JSON.parse(r.output));
    }
    if (req.method === "POST" && url.pathname === "/api/ask") {
      const { question } = await readBody(req);
      if (!question || !question.trim()) return sendJson(res, 400, { error: "empty question" });
      const r = await runAgent(["ask", question.trim()], 90000);
      if (!r.ok) return sendJson(res, 500, { error: r.error || r.output });
      return sendJson(res, 200, { output: r.output.trim() });
    }
    if (req.method === "POST" && url.pathname === "/api/rebalance-propose") {
      const { targets } = await readBody(req);
      if (!targets || !targets.trim()) return sendJson(res, 400, { error: "empty targets" });
      const r = await runAgent(["rebalance", targets.trim(), "--json"], 90000);
      if (!r.ok) return sendJson(res, 500, { error: (r.error || r.output).trim() });
      return sendJson(res, 200, JSON.parse(r.output));
    }
    if (req.method === "POST" && url.pathname === "/api/rebalance-confirm") {
      const r = await runAgent(["rebalance-confirm"], 300000);
      const txHashes = [...new Set((r.output.match(TX_RE) || []))];
      if (!r.ok) return sendJson(res, 500, { error: (r.error || r.output).trim(), output: r.output, txHashes });
      return sendJson(res, 200, { output: r.output.trim(), txHashes });
    }
    res.writeHead(404);
    res.end("not found");
  } catch (e) {
    sendJson(res, 500, { error: String(e?.message || e) });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`StockPilot demo server: http://127.0.0.1:${PORT}`);
});
