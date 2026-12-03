import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const workflow = JSON.parse(
  readFileSync(new URL("../n8n/faq-agent-12-nodes.json", import.meta.url), "utf8"),
);
const keep = [
  "Nhận câu hỏi", "Kiểm tra HMAC", "Chữ ký hợp lệ?", "Trả lỗi 401",
  "Chuẩn hóa câu hỏi", "Có câu hỏi?", "Trả lỗi 400", "Tạo embedding",
];
const nodes = keep.map((name) => {
  const node = workflow.nodes.find((entry) => entry.name === name);
  assert(node, `Workflow FAQ thiếu node ${name}`);
  return node;
});
const embedding = nodes.at(-1);
assert.equal(embedding.type, "n8n-nodes-base.httpRequest");
embedding.parameters.url = "http://127.0.0.1:5680/embed";
embedding.parameters.authentication = "none";
delete embedding.parameters.genericAuthType;
delete embedding.credentials;

const reply = {
  id: "smoke-response",
  name: "Phản hồi kiểm thử",
  type: "n8n-nodes-base.respondToWebhook",
  typeVersion: 1.4,
  position: [960, 140],
  parameters: { respondWith: "json", responseBody: "={{ $json }}", options: {} },
};

const connections = {};
for (const name of keep.slice(0, -1)) {
  if (!workflow.connections[name]) continue;
  const outputs = workflow.connections[name].main;
  assert(outputs.flat().every(({ node }) => keep.includes(node)));
  connections[name] = workflow.connections[name];
}
connections[embedding.name] = {
  main: [[{ node: reply.name, type: "main", index: 0 }]],
};

const mockSource = `
import { createServer } from "node:http";
createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/embed") {
    res.writeHead(404).end();
    return;
  }
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const input = JSON.parse(raw);
  res.writeHead(200, { "Content-Type": "application/json" })
    .end(JSON.stringify({ text: input.content.parts[0].text, dimensions: input.embedContentConfig.outputDimensionality }));
}).listen(5680, "127.0.0.1");
`;

const container = "vku-faq-hmac-" + randomBytes(8).toString("hex");
const secret = randomBytes(32).toString("hex");
const temp = mkdtempSync(join(tmpdir(), "vku-faq-hmac-"));
const fixture = join(temp, "workflow.json");
const mock = join(temp, "embed.mjs");
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", timeout: 180_000 }).trim();
let created = false;

async function request(url, options, timeout = 1500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    return { ok: response.ok, status: response.status, text: await response.text() };
  } finally {
    clearTimeout(timer);
  }
}

try {
  writeFileSync(fixture, JSON.stringify({
    id: "vkuFaqHmacSmoke",
    name: "VKU FAQ HMAC smoke",
    nodes: [...nodes, reply],
    connections,
    settings: { executionOrder: "v1" },
  }));
  writeFileSync(mock, mockSource);
  docker("create", "--name", container, "--publish", "127.0.0.1::5678",
    "--env", `WEBHOOK_SECRET=${secret}`,
    "--env", "NODE_FUNCTION_ALLOW_BUILTIN=crypto",
    "--env", "N8N_BLOCK_ENV_ACCESS_IN_NODE=false",
    "--env", "N8N_DIAGNOSTICS_ENABLED=false",
    "--env", "N8N_VERSION_NOTIFICATIONS_ENABLED=false",
    "--entrypoint", "/bin/sh", "n8nio/n8n:2.41.7", "-ec",
    "n8n import:workflow --input=/tmp/workflow.json && " +
    "n8n publish:workflow --id=vkuFaqHmacSmoke && " +
    "(node /tmp/embed.mjs & exec n8n start)");
  created = true;
  docker("cp", fixture, container + ":/tmp/workflow.json");
  docker("cp", mock, container + ":/tmp/embed.mjs");
  docker("start", container);

  const binding = docker("port", container, "5678/tcp");
  assert.match(binding, /^127\.0\.0\.1:\d+$/);
  const url = "http://" + binding;
  let ready = false;
  for (let attempt = 0; attempt < 60 && !ready; attempt++) {
    try {
      ready = (await request(url + "/healthz/readiness")).ok;
    } catch {
      // n8n may still be initializing SQLite.
    }
    if (!ready) await delay(1000);
  }
  assert(ready, "n8n kiểm thử chưa sẵn sàng.");

  const searchQuery = "Học phí học kỳ được tính thế nào?";
  const body = JSON.stringify({ question: "Học phí?", searchQuery }, null, 2);
  const signature = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
  const incorrect = signature.replace(/^sha256=[0-9a-f]/, (part) =>
    "sha256=" + (part.endsWith("0") ? "1" : "0"));
  async function send(value) {
    const headers = {
      "content-type": "application/json",
      "x-event-type": "FAQ_QUESTION",
    };
    if (value) headers["x-signature"] = value;
    const res = await request(url + "/webhook/student-faq", {
      method: "POST", headers, body,
    }, 15_000);
    try {
      return { status: res.status, body: JSON.parse(res.text) };
    } catch {
      throw new Error(`Webhook FAQ trả HTTP ${res.status}, body không phải JSON.`);
    }
  }

  // This n8n version registers published webhooks asynchronously after startup.
  let missing = await send();
  for (let attempt = 0; missing.status === 404 && attempt < 35; attempt++) {
    await delay(1000);
    missing = await send();
  }
  const rejected = { status: 401, body: { error: "invalid_signature" } };
  assert.deepEqual(missing, rejected, "Thiếu chữ ký");
  console.log("PASS Thiếu chữ ký → 401");
  assert.deepEqual(await send(incorrect), rejected, "Sai chữ ký");
  console.log("PASS Sai chữ ký → 401");
  const accepted = await send(signature);
  assert.deepEqual(accepted, {
    status: 200, body: { text: searchQuery, dimensions: 768 },
  });
  console.log("PASS Chữ ký đúng → node Tạo embedding gửi truy vấn đã chuẩn hóa");
} catch (error) {
  if (created) {
    try { console.error(docker("logs", "--tail", "25", container).replaceAll(secret, "[redacted]")); } catch {}
  }
  console.error(error.message.replaceAll(secret, "[redacted]"));
  process.exitCode = 1;
} finally {
  try {
    if (created) docker("rm", "-fv", container);
  } finally {
    rmSync(fixture, { force: true });
    rmSync(mock, { force: true });
    rmdirSync(temp);
  }
}
