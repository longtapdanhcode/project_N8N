import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from 'node:util';

const flow = process.argv[2];
if (!['faq', 'assignment', 'thesis'].includes(flow) || process.argv.length !== 3) {
  console.error('Cách chạy: node scripts/test-n8n-ai-e2e.mjs <faq|assignment|thesis>');
  process.exit(2);
}

const env = parseEnv(readFileSync(new URL('../backend/.env', import.meta.url), 'utf8'));
const localHosts = new Set(['localhost', '127.0.0.1']);
const backend = new URL('http://127.0.0.1:3001');
const studentId = 'E2E-N8N-' + randomBytes(8).toString('hex');
const mongoContainer = process.env.VKU_E2E_MONGO_CONTAINER || 'vku-mongo';

async function request(base, path, method = 'GET', payload, extra = {}, timeout = 10000) {
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
      ...extra,
    },
    body: payload,
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  });
  return { status: response.status, data: await response.json().catch(() => null) };
}

function backendRequest(path, method, body, headers = {}, timeout) {
  return request(backend, path, method, body === undefined ? undefined : JSON.stringify(body), {
    ...(env.PORTAL_API_KEY ? { 'x-portal-key': env.PORTAL_API_KEY } : {}),
    ...headers,
  }, timeout);
}

function requireWebhook(key, path) {
  const url = new URL(env[key]);
  assert(url.protocol === 'http:' && localHosts.has(url.hostname) && url.pathname === path,
    key + ' phải là webhook trên máy cục bộ.');
  return url;
}

function localMongo() {
  const uri = new URL(env.MONGO_URI);
  const database = uri.pathname.slice(1);
  assert(uri.protocol === 'mongodb:' && localHosts.has(uri.hostname) && /^vku-ai-support(?:-local)?$/.test(database),
    'Chỉ chạy kiểm thử ghi dữ liệu trên MongoDB cục bộ của dự án.');
  const ports = execFileSync('docker', ['port', mongoContainer, '27017/tcp'], { encoding: 'utf8', timeout: 10000 });
  assert(ports.trim().split(/\r?\n/).some(line => line.endsWith(':' + (uri.port || '27017'))),
    'Cổng MongoDB của container không khớp MONGO_URI.');
  return code => {
    const out = execFileSync('docker', ['exec', mongoContainer, 'mongosh', '--quiet', database, '--eval', code],
      { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] });
    return JSON.parse(out.trim());
  };
}

async function testFaq() {
  requireWebhook('N8N_FAQ_URL', '/webhook/student-faq');
  const { hostname } = new URL(env.SUPABASE_URL);
  try {
    await lookup(hostname);
  } catch (error) {
    console.error('BLOCKED FAQ: Supabase không phân giải được DNS (' + (error.code || error.name) + ').');
    process.exitCode = 2;
    return;
  }
  const response = await backendRequest('/faq/ask', 'POST', { question: 'Làm sao tra cứu quy chế học vụ?' }, {}, 125000);
  assert.equal(response.status, 200, 'Backend FAQ');
  assert.equal(response.data?.dispatched_to_n8n, true);
  assert(typeof response.data.answer === 'string' && response.data.answer.trim());
  console.log('PASS FAQ: nhận câu trả lời qua backend và n8n.');
}

async function testAssignment() {
  const webhook = requireWebhook('N8N_ASSIGNMENT_URL', '/webhook/assignment-analyzed');
  const query = localMongo();
  assert(env.WEBHOOK_SECRET, 'Thiếu khóa ký webhook của backend.');
  const assignmentTitle = 'Bài nộp kiểm thử n8n';
  const submission = await backendRequest('/submissions', 'POST', {
    studentId, assignmentTitle,
    content: 'Thiết kế thư viện với bảng Sách, Độc giả và Phiếu mượn.',
    criteria: ['Nêu các thực thể và quan hệ'],
  });
  assert.equal(submission.status, 201, 'Tạo bài nộp kiểm thử');
  const { submissionId, readToken } = submission.data;
  assert.match(submissionId, /^[a-f0-9-]{36}$/);
  assert.match(readToken, /^[a-f0-9]{64}$/);
  const messageId = 'assignment:' + submissionId;
  const deliveryFilter = JSON.stringify({ deliveryId: 'assignment-analyzed:' + messageId });
  const submissionFilter = JSON.stringify({ _id: submissionId, studentId });
  const deadline = Date.now() + 115000;
  let status;
  try {
    while (Date.now() < deadline) {
      const response = await backendRequest('/submissions/' + submissionId, 'GET', undefined, { 'x-submission-token': readToken });
      assert.equal(response.status, 200, 'Đọc kết quả kiểm thử');
      status = response.data.status;
      assert.notEqual(status, 'FAILED', 'Workflow xử lý bài nộp thất bại.');
      if (response.data.notification && response.data.feedback) {
        const delivery = query('const d=db.n8n_deliveries.findOne(' + deliveryFilter + ');print(JSON.stringify({done:d?.status==="done",ttl:d?.expiresAt instanceof Date}));');
        if (delivery.done) {
          assert(delivery.ttl, 'Mã chống trùng cần có ngày hết hạn.');
          assert.equal(status, 'COMPLETED');
          assert.equal(response.data.notification.status, 'COMPLETED');
          assert(typeof response.data.feedback.summary === 'string' && response.data.feedback.summary.trim());
          assert(response.data.feedback.score >= 0 && response.data.feedback.score <= 10);
          const body = JSON.stringify({ submissionId, studentId, assignmentTitle, event: 'ASSIGNMENT_ANALYZED' });
          const signature = createHmac('sha256', env.WEBHOOK_SECRET).update(body).digest('hex');
          const replay = await request(webhook, webhook.pathname, 'POST', body, {
            'x-signature': 'sha256=' + signature,
            'x-event-type': 'ASSIGNMENT_ANALYZED',
            'x-delivery-id': messageId,
          }, 15000);
          assert.equal(replay.status, 200, 'Phản hồi cho sự kiện gửi lại');
          assert.deepEqual(replay.data, { ok: true, submissionId });
          console.log('PASS Bài tập: đã lưu nhận xét và thông báo, gửi lại trả kết quả đã lưu.');
          return;
        }
      }
      await delay(2500);
    }
    throw Error('Hết thời gian chờ nhận xét và bản ghi chống trùng.');
  } finally {
    if (status === 'COMPLETED' || status === 'FAILED') {
      query('db.submissions.deleteOne(' + submissionFilter + ');db.n8n_deliveries.deleteOne(' + deliveryFilter + ');print(JSON.stringify(true));');
    } else {
      console.error('Bài nộp thử vẫn đang xử lý, giữ lại để kiểm tra: ' + submissionId);
    }
  }
}

async function testThesis() {
  requireWebhook('N8N_THESIS_URL', '/webhook/thesis-milestone-updated');
  const query = localMongo();
  const thesisId = randomBytes(12).toString('hex');
  const milestoneId = randomBytes(12).toString('hex');
  const filter = '{_id:ObjectId(' + JSON.stringify(thesisId) + '),studentId:' + JSON.stringify(studentId) + '}';
  query('const f=' + filter + ';db.theses.insertOne({...f,title:"Đồ án E2E giả lập",description:"Thiết kế hệ thống thư viện cho dữ liệu mẫu.",progressPercent:0,defenseStatus:"NOT_ELIGIBLE",milestones:[{_id:ObjectId(' + JSON.stringify(milestoneId) + '),title:"Viết đề cương thư viện",deadline:new Date(Date.now()+86400000),status:"PENDING",aiFeedback:null}]});print(JSON.stringify(true));');
  try {
    for (const status of ['PENDING', 'IN_PROGRESS', 'COMPLETED']) {
      const response = await backendRequest('/theses/' + thesisId + '/milestones/' + milestoneId, 'PATCH', { status }, {}, 125000);
      assert.equal(response.status, 200, status + ' HTTP');
      assert.equal(response.data?.success, true);
      const actual = query('const m=db.theses.findOne(' + filter + ')?.milestones[0];print(JSON.stringify({status:m?.status,feedback:typeof m?.aiFeedback==="string"&&m.aiFeedback.trim().length>0}));');
      assert.deepEqual(actual, { status, feedback: status === 'COMPLETED' });
    }
    console.log('PASS Đồ án: 3 trạng thái, chỉ mốc hoàn thành có nhận xét.');
  } finally {
    query('print(JSON.stringify(db.theses.deleteOne(' + filter + ').deletedCount));');
  }
}

try {
  await ({ faq: testFaq, assignment: testAssignment, thesis: testThesis }[flow])();
} catch (error) {
  console.error('FAIL ' + flow + ': ' + (error.stderr ? 'Thao tác Docker hoặc MongoDB thất bại.' : error.message));
  process.exitCode = 1;
}
