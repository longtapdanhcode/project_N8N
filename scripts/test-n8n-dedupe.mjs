// Kiểm tra bước chống trùng theo X-Delivery-Id của 3 workflow đăng ký học phần,
// điểm danh offline và cảnh báo học vụ trên n8n + MongoDB tạm (Docker).
// Node Postgres/Gmail được thay bằng node Code giả lập để không cần dịch vụ thật.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const MOCKS = {
  "course-registration": {
    "3. Query Prerequisites": "return [{ json: { prerequisite_satisfied: true } }];",
    "5. Check Capacity":
      "return [{ json: { remaining_slots: 5, course_name: 'Lập trình web', schedule_day: 2, start_period: 1, end_period: 3 } }];",
    "7. Check Schedule Conflict": "return [{ json: { conflict_count: 0 } }];",
    "9. Execute DB Transaction":
      "if ($('2. Verify HMAC Code').first().json.class_section_id === 'FAIL') throw new Error('db down');\n" +
      // registered_at mô phỏng driver Postgres đọc nhầm timestamp không múi giờ (lệch 7 giờ).
      "return [{ json: { id: 'tx-' + Math.random().toString(36).slice(2), registered_at: '2026-12-04T23:05:05.135Z', registered_at_utc: '2026-12-05T06:05:05.135Z' } }];",
    "11. Send Confirmation Email": "return $input.all();",
  },
  "attendance-offline-sync": {
    "4. Query Existing Logs": "return [{ json: {} }];",
    "7. Execute LWW Upsert":
      "if ($json.accepted.some((r) => r.student_id === 'FAIL')) throw new Error('db down');\n" +
      "return [{ json: { applied_count: $json.accepted.length } }];",
    "8. Save Sync Audit Log": "return [{ json: { sync_audit_id: Math.random() } }];",
    "9. Query Absence Stat": "return [{ json: {} }];",
  },
  "academic-warning-alert": {
    "8. Send Advisor Email": "return $input.all();",
    "9. Send Student Notice Email":
      "if (String($('2. Parse Aggregation').first().json.student_email).startsWith('fail')) throw new Error('smtp down');\n" +
      "return $input.all();",
    "10. Save Warning Log Postgres":
      "return [{ json: { warning_record_id: 'w-' + Math.random().toString(36).slice(2) } }];",
  },
};
const EVENT = {
  "course-registration": "COURSE_REGISTRATION",
  "attendance-offline-sync": "OFFLINE_ATTENDANCE_SYNC",
  "academic-warning-alert": "ACADEMIC_WARNING_ALERT",
};

const tag = randomBytes(6).toString("hex");
const network = "vku-dedupe-" + tag;
const mongo = "vku-dedupe-mongo-" + tag;
const n8n = "vku-dedupe-n8n-" + tag;
const secret = randomBytes(32).toString("hex");
const temp = mkdtempSync(join(tmpdir(), "vku-dedupe-"));
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8", timeout: 180_000, stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const mongosh = (script) =>
  docker("exec", mongo, "mongosh", "--quiet", "vku", "--eval", script);
const created = [];

function fixture(scope) {
  const workflow = JSON.parse(
    readFileSync(new URL(`../n8n/${scope}.json`, import.meta.url), "utf8"),
  );
  const mocked = new Set();
  for (const node of workflow.nodes) {
    const code = MOCKS[scope][node.name];
    if (code) {
      node.type = "n8n-nodes-base.code";
      node.typeVersion = 2;
      node.parameters = { jsCode: code };
      delete node.credentials;
      delete node.webhookId;
      delete node.alwaysOutputData;
      mocked.add(node.name);
    }
    if (node.type === "n8n-nodes-base.mongoDb") {
      node.credentials = { mongoDb: { id: "vkuDedupeMongo", name: "Mongo kiểm thử" } };
    }
  }
  assert.equal(mocked.size, Object.keys(MOCKS[scope]).length, `${scope}: thiếu node để giả lập`);
  assert(
    workflow.nodes.every((n) => !/postgres|gmail/i.test(n.type)),
    `${scope}: còn node Postgres/Gmail chưa giả lập`,
  );
  return { ...workflow, id: "vkuDedupe" + scope.replace(/\W/g, "").slice(0, 20), active: false };
}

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
  const workflows = Object.keys(MOCKS).map(fixture);
  writeFileSync(join(temp, "workflows.json"), JSON.stringify(workflows));
  writeFileSync(join(temp, "credentials.json"), JSON.stringify([{
    id: "vkuDedupeMongo",
    name: "Mongo kiểm thử",
    type: "mongoDb",
    data: {
      configurationType: "connectionString",
      connectionString: `mongodb://${mongo}:27017`,
      database: "vku",
    },
  }]));

  docker("network", "create", network);
  created.unshift(["network", "rm", network]);
  docker("run", "-d", "--name", mongo, "--network", network, "mongo:6.0");
  created.unshift(["rm", "-fv", mongo]);
  docker("create", "--name", n8n, "--network", network, "--publish", "127.0.0.1::5678",
    "--env", `WEBHOOK_SECRET=${secret}`,
    "--env", "NODE_FUNCTION_ALLOW_BUILTIN=crypto",
    "--env", "N8N_BLOCK_ENV_ACCESS_IN_NODE=false",
    "--env", "N8N_DIAGNOSTICS_ENABLED=false",
    "--env", "N8N_VERSION_NOTIFICATIONS_ENABLED=false",
    "--entrypoint", "/bin/sh", "n8nio/n8n:2.41.7", "-ec",
    "n8n import:credentials --input=/tmp/credentials.json && " +
    "n8n import:workflow --input=/tmp/workflows.json && " +
    workflows.map((w) => `n8n publish:workflow --id=${w.id} && `).join("") +
    "exec n8n start");
  created.unshift(["rm", "-fv", n8n]);
  docker("cp", join(temp, "workflows.json"), n8n + ":/tmp/workflows.json");
  docker("cp", join(temp, "credentials.json"), n8n + ":/tmp/credentials.json");
  docker("start", n8n);

  // Backend tạo hai chỉ mục này khi khởi động (backend/src/modules/n8n-delivery).
  for (let i = 0; ; i++) {
    try {
      mongosh("db.n8n_deliveries.createIndex({ deliveryId: 1 }, { unique: true }); " +
        "db.n8n_deliveries.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })");
      break;
    } catch (error) {
      if (i > 30) throw error;
      await delay(1000);
    }
  }

  const url = "http://" + docker("port", n8n, "5678/tcp");
  let ready = false;
  for (let i = 0; i < 90 && !ready; i++) {
    try { ready = (await request(url + "/healthz/readiness")).ok; } catch {}
    if (!ready) await delay(1000);
  }
  assert(ready, "n8n kiểm thử chưa sẵn sàng.");

  async function send(scope, payload, deliveryId) {
    const body = JSON.stringify(payload);
    const headers = {
      "content-type": "application/json",
      "x-event-type": EVENT[scope],
      "x-signature": "sha256=" + createHmac("sha256", secret).update(body).digest("hex"),
    };
    if (deliveryId) headers["x-delivery-id"] = deliveryId;
    const res = await request(`${url}/webhook/${scope}`, { method: "POST", headers, body }, 20_000);
    let parsed;
    try { parsed = JSON.parse(res.text); } catch { parsed = res.text; }
    return { status: res.status, body: parsed };
  }
  const record = (id) => JSON.parse(mongosh(
    `JSON.stringify(db.n8n_deliveries.findOne({ deliveryId: ${JSON.stringify(id)} }))`,
  ));

  // Webhook đã publish được đăng ký bất đồng bộ sau khi n8n khởi động.
  for (const scope of Object.keys(MOCKS)) {
    let res = await send(scope, {}, "warmup-" + tag);
    for (let i = 0; res.status === 404 && i < 40; i++) {
      await delay(1000);
      res = await send(scope, {}, "warmup-" + tag);
    }
    assert.equal(res.status, 400, `${scope}: chưa sẵn sàng (HTTP ${res.status})`);
  }

  const pass = (msg) => console.log("PASS " + msg);

  // --- Đăng ký học phần ---
  const reg = {
    student_id: "23IT001", student_email: "sv@example.edu.vn", semester: "2026-1",
    course_id: "IT101", class_section_id: "IT101.01",
  };
  const first = await send("course-registration", reg, "reg-" + tag);
  assert.equal(first.status, 200, JSON.stringify(first));
  assert.equal(first.body.success, true);
  assert.equal(first.body.registered_at, "2026-12-05T06:05:05.135Z");
  assert.equal(first.body.registered_at_display, "13:05 05/12/2026");
  assert.equal(record(`course-registration:reg-${tag}`).status, "done");
  const again = await send("course-registration", reg, "reg-" + tag);
  assert.deepEqual(again, first);
  pass("Đăng ký: gửi lại cùng mã → nhận đúng kết quả lần đầu (cùng transaction_id), không ghi lại");

  const failed = await send("course-registration", { ...reg, class_section_id: "FAIL" }, "reg-fail-" + tag);
  assert.equal(failed.status, 503, JSON.stringify(failed));
  assert.equal(record(`course-registration:reg-fail-${tag}`), null);
  pass("Đăng ký: lỗi cơ sở dữ liệu → 503 và bỏ đánh dấu để gửi lại được");

  const bad = await send("course-registration", { student_id: "23IT001" }, "reg-bad-" + tag);
  assert.equal(bad.status, 400);
  assert.equal(record(`course-registration:reg-bad-${tag}`), null);
  pass("Đăng ký: dữ liệu thiếu → 400, không giữ đánh dấu");

  mongosh(`db.n8n_deliveries.insertOne({ deliveryId: 'course-registration:busy-${tag}', status: 'processing', expiresAt: new Date(Date.now() + 600000) })`);
  const busy = await send("course-registration", reg, "busy-" + tag);
  assert.equal(busy.status, 409);
  assert.equal(busy.body.error, "delivery_in_progress");
  assert.equal(busy.body.success, false);
  pass("Đăng ký: mã đang được xử lý → 409 delivery_in_progress");

  const forged = await request(`${url}/webhook/course-registration`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-event-type": "COURSE_REGISTRATION", "x-signature": "sha256=" + "0".repeat(64), "x-delivery-id": "forged-" + tag },
      body: JSON.stringify(reg),
    }, 20_000);
  assert.equal(forged.status, 401);
  assert.equal(record(`course-registration:forged-${tag}`), null);
  pass("Đăng ký: sai chữ ký → 401, không ghi gì vào n8n_deliveries");

  // --- Điểm danh offline ---
  const batch = {
    device_id: "lab-01",
    records: [{ student_id: "23IT001", class_section_id: "IT101.01", session_date: "2026-12-01", status: "PRESENT", timestamp: "2026-12-01T01:00:00Z" }],
  };
  const sync1 = await send("attendance-offline-sync", batch, "att-" + tag);
  assert.equal(sync1.status, 200, JSON.stringify(sync1));
  assert.match(sync1.body.ack_token, /^ACK_/);
  await delay(5);
  const sync2 = await send("attendance-offline-sync", batch, "att-" + tag);
  assert.deepEqual(sync2, sync1);
  pass("Điểm danh: gửi lại cùng lô → nhận lại đúng ack_token cũ");

  const syncFail = await send("attendance-offline-sync", {
    ...batch, records: [{ ...batch.records[0], student_id: "FAIL" }],
  }, "att-fail-" + tag);
  assert.equal(syncFail.status, 503, JSON.stringify(syncFail));
  assert.equal(record(`attendance-offline-sync:att-fail-${tag}`), null);
  pass("Điểm danh: lỗi khi ghi → 503 (trước đây dừng workflow) và bỏ đánh dấu");

  // --- Cảnh báo học vụ ---
  const warn = {
    student_id: "23IT050", full_name: "Nguyễn Văn A (minh họa)", student_email: "sv@example.edu.vn",
    advisor_email: "cvht@example.edu.vn", gpa: 1.2, absent_rate: 10, failed_credits: 4,
  };
  const w1 = await send("academic-warning-alert", warn, "warn-" + tag);
  assert.equal(w1.status, 200, JSON.stringify(w1));
  assert.equal(w1.body.warning_tier, "LEVEL_2");
  const w2 = await send("academic-warning-alert", warn, "warn-" + tag);
  assert.deepEqual(w2, w1);
  pass("Cảnh báo: quét lại trong ngày → không gửi email lần hai, trả kết quả cũ");

  const partial = await send("academic-warning-alert", { ...warn, student_email: "fail@example.edu.vn" }, "warn-partial-" + tag);
  assert.equal(partial.status, 200, JSON.stringify(partial));
  assert.equal(partial.body.partial, true);
  assert.equal(record(`academic-warning-alert:warn-partial-${tag}`).status, "done");
  const partialAgain = await send("academic-warning-alert", { ...warn, student_email: "fail@example.edu.vn" }, "warn-partial-" + tag);
  assert.deepEqual(partialAgain, partial);
  pass("Cảnh báo: email cố vấn đã gửi rồi bước sau lỗi → ghi đã xử lý, không gửi lại cố vấn");

  const none = await send("academic-warning-alert", { ...warn, gpa: 3.5 }, "warn-none-" + tag);
  assert.equal(none.status, 200);
  assert.equal(none.body.skipped, true);
  pass("Cảnh báo: không thuộc diện cảnh báo → 200 skipped");
} catch (error) {
  try { console.error(docker("logs", "--tail", "30", n8n).replaceAll(secret, "[redacted]")); } catch {}
  console.error(String(error?.stack || error).replaceAll(secret, "[redacted]"));
  process.exitCode = 1;
} finally {
  for (const args of created) {
    try { docker(...args); } catch {}
  }
  rmSync(temp, { recursive: true, force: true });
}
