# Nối ba workflow của sinh viên với NestJS

FAQ có 15 node, gồm các bước xác thực webhook. Mốc đồ án có 12 node và bài nộp có 24 node, gồm các bước chống trùng. Backend bổ sung API cho FAQ, bài nộp và mốc đồ án; ba luồng đăng ký học phần/điểm danh/cảnh báo của nhóm khác vẫn dùng API cũ, mỗi luồng 24 node gồm cả bước chống trùng.

## Chạy backend

Trong `backend/`, dùng Node.js 24.9 trở lên để chạy được bộ test Jest với NestJS ESM:

```sh
npm ci
npm run build
npm test -- --runInBand
npm run start:dev
```

Giữ cấu hình MongoDB, Redis, Supabase và Gemini trong `.env` riêng của bạn. Đối chiếu `.env.example`, bổ sung:

```dotenv
PORT=3001
N8N_FAQ_URL=http://DIA_CHI_N8N:5678/webhook/student-faq
N8N_ASSIGNMENT_URL=http://DIA_CHI_N8N:5678/webhook/assignment-analyzed
N8N_THESIS_URL=http://DIA_CHI_N8N:5678/webhook/thesis-milestone-updated
WEBHOOK_SECRET=KHOA_HMAC_CHUNG
N8N_INTERNAL_API_KEY=KHOA_NOI_BO_RIENG
```

Thay địa chỉ và khóa; không commit `.env`. Sinh mỗi khóa bằng `openssl rand -hex 32`. Backend và n8n phải dùng cùng `WEBHOOK_SECRET`; khóa nội bộ phải khác API key Gemini. Cổng web mặc định dùng 3000. Trong Docker Compose, backend gọi n8n qua `http://vku-n8n:5678` và n8n gọi backend bằng tên service `vku-backend`.

## Cấu hình n8n trên Linux

Import lại các JSON đã cập nhật. Đặt biến môi trường của n8n:

```dotenv
WEBHOOK_SECRET=KHOA_HMAC_CHUNG
NESTJS_BASE_URL=http://DIA_CHI_BACKEND:3001
NODE_FUNCTION_ALLOW_BUILTIN=crypto
```

Nếu sử dụng task runner riêng, cho phép module `crypto` ở runner. Code node phải được phép đọc biến môi trường; nếu bị chặn hãy nhờ người quản lý n8n cấu hình quyền phù hợp.

`DIA_CHI_BACKEND` phải truy cập được từ n8n: tên service khi cùng Docker network hoặc IP máy chạy backend. `localhost` chỉ đúng khi backend chạy trong cùng môi trường mạng với tiến trình n8n. Docker trên Linux cần ánh xạ `host.docker.internal:host-gateway` nếu dùng tên đó để truy cập host.

Tạo hai Header Auth credential độc lập:

| Dùng cho | Name | Value |
|---|---|---|
| Gemini | `x-goog-api-key` | API key Gemini |
| Đọc bài/lưu nhận xét/lưu thông báo/lưu phản hồi đồ án | `x-internal-api-key` | Giá trị `N8N_INTERNAL_API_KEY` ở backend |

FAQ: thay `YOUR_PROJECT` trong node Supabase bằng địa chỉ dự án, chọn Custom Auth với hai header `apikey` và `Authorization: Bearer ...`. Cần có RPC `hybrid_search_rrf`, tài liệu và vector 768 chiều. Chọn model Gemini mà tài khoản của bạn được phép dùng trong URL node Gemini (và trường `model` ở node Lưu kết quả). Backend chỉ lưu model do workflow gửi, không tự chọn model.

Đồ án: chọn MongoDB credential, đúng database backend cấu hình trong `MONGO_URI` và collection `theses`. `thesisId` và `milestoneId` là các Mongo ObjectId 24 ký tự hex.

Publish/activate các workflow trước khi gọi production webhook. Backend gửi `X-Signature` HMAC-SHA256 trên body gốc. Workflow FAQ bật **Raw Body** ở node **Nhận câu hỏi**, kiểm tra chữ ký và `X-Event-Type: FAQ_QUESTION`, rồi trả `401` nếu chữ ký thiếu hoặc sai. Payload hợp lệ đi tiếp với `history` và `searchQuery`. Workflow bài nộp nhận body có `event: ASSIGNMENT_ANALYZED`; workflow đồ án nhận header `X-Event-Type: THESIS_MILESTONE_UPDATED`.

## Kiểm thử chữ ký FAQ

Chạy `node scripts/test-n8n-faq-hmac.mjs` từ thư mục gốc khi Docker đang chạy. Script tạo n8n 2.41.7 tạm, ký dữ liệu mẫu bằng khóa ngẫu nhiên và kiểm tra ba ca. Thiếu hoặc sai chữ ký phải trả HTTP 401. Chữ ký đúng phải đi qua node **Tạo embedding**, dùng endpoint giả lập để đối chiếu truy vấn đã chuẩn hóa. Script dọn container sau khi chạy.

## API và dữ liệu kiểm thử

| API | Mục đích |
|---|---|
| `POST /faq/ask` | Gửi `{question, studentId?}` sang FAQ n8n, trả câu trả lời |
| `POST /submissions` | Lưu `{studentId, assignmentTitle, content, criteria?}` vào MongoDB rồi đưa vào BullMQ |
| `GET /submissions/:id` | PWA đọc trạng thái/nhận xét/thông báo bằng header `x-submission-token` |
| `GET /api/internal/submissions/:id` | n8n đọc nội dung bài nộp |
| `POST /api/internal/submissions/:id/ai-feedback` | n8n lưu `{submissionId, studentId, model, feedback}`; feedback gồm summary, score 0–10, strengths, weaknesses, suggestions |
| `POST /api/internal/notifications/assignment-analyzed` | Lưu thông báo từ nhận xét đã lưu, không tạo thêm thông báo khi gọi lại |
| `PATCH /theses/:id/milestones/:milestoneId` | Gửi `{status}` để cập nhật mốc và gọi n8n |
| `POST /internal/theses/:id/milestones/:milestoneId/feedback` | n8n gửi `{aiFeedback}`; lưu khi mốc còn COMPLETED, không gọi lại webhook |

Các API `/api/internal/...` và `/internal/...` yêu cầu Header Auth nội bộ. Không đưa khóa nội bộ vào PWA. `POST /submissions` trả `submissionId` và `readToken`; PWA giữ token riêng cho bài nộp để gọi GET. Backend lưu hash của token. Trong cổng sinh viên, các thao tác nộp bài, FAQ và cập nhật mốc đi qua API của cổng web có phiên đăng nhập. Các ví dụ gọi NestJS trực tiếp dưới đây dành cho kiểm thử trên môi trường được phép.

Ví dụ nộp bài:

```sh
curl -X POST http://localhost:3001/submissions \
  -H 'Content-Type: application/json' \
  -d '{"studentId":"23IT123","assignmentTitle":"Bài 1 - Danh sách liên kết","content":"Danh sách liên kết đơn gồm các nút chứa dữ liệu và con trỏ next.","criteria":["Đúng kiến thức","Trình bày rõ"]}'
```

Đọc kết quả:

```sh
curl http://localhost:3001/submissions/ID_TRA_VE \
  -H 'x-submission-token: TOKEN_TRA_VE'
```

Chờ trạng thái COMPLETED hoặc FAILED. BullMQ thử tối đa ba lần khi n8n lỗi; callback lưu cùng record nên không nhân bản thông báo. Nếu Redis lỗi khi nhận bài, trạng thái lưu là QUEUE_FAILED.

Thông báo hiện được lưu bền và có thể đọc bằng GET; giao diện PWA chưa nối các API mới, chưa có Socket.io push. Kiểm thử cục bộ mock MongoDB/Redis/n8n; chưa chứng minh kết nối thật tới n8n của nhóm trên Linux.

## Chống trùng theo X-Delivery-Id

Backend gửi lại một sự kiện khi chắc n8n chưa xử lý xong (lỗi kết nối, HTTP 429/502/503/504), và PWA gửi lại lô điểm danh hoặc đăng ký với cùng `Idempotency-Key`. Mọi lần gửi lại giữ nguyên header `X-Delivery-Id`, nên workflow có tác dụng phụ phải bỏ qua mã đã xử lý.

### Cách hoạt động

Workflow ghi mã vào bộ sưu tập MongoDB `n8n_deliveries` trước khi làm việc thật. Credential MongoDB trong n8n phải trỏ tới cùng database với `MONGO_URI` của backend. Docker Compose dùng `vku-ai-support` mặc định; khi chạy backend riêng, dùng tên database thực tế trong cấu hình.

| Tình huống | Trả về |
|---|---|
| Mã mới | Xử lý bình thường, ghi `status: done` kèm kết quả, giữ 7 ngày |
| Mã đã xử lý xong | HTTP 200 với đúng kết quả lần đầu, không chạy lại |
| Mã đang được xử lý (hai lần gửi cùng lúc) | HTTP 409 `delivery_in_progress`; bên gửi thử lại sau |
| Một bước xử lý lỗi | Xóa đánh dấu, trả 502 để bên gửi gửi lại an toàn |
| Không ghi hoặc đọc được MongoDB | HTTP 503, không xử lý (thà chậm còn hơn chạy trùng) |
| Thiếu `X-Delivery-Id` | Vẫn xử lý, nhưng không bỏ trùng được |

Bản ghi đang xử lý tự hết hạn sau 10 phút (TTL), nên một lần chạy bị bỏ dở không chặn mãi các lần gửi lại.

Việc chặn trùng dựa vào chỉ mục duy nhất trên `deliveryId`. Backend tự tạo chỉ mục này và chỉ mục TTL trên `expiresAt` khi khởi động (`backend/src/modules/n8n-delivery`). Nếu n8n ghi vào database khác, tạo thủ công:

```js
db.n8n_deliveries.createIndex({ deliveryId: 1 }, { unique: true })
db.n8n_deliveries.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
```

Thiếu chỉ mục duy nhất thì workflow vẫn chạy nhưng không chặn được trùng.

### Workflow trong repo

- **Bài nộp** đã có bộ node này. Backend gửi `X-Delivery-Id: assignment:<submissionId>` cho mọi lần BullMQ thử lại, nên lần thử lại sau khi n8n đã chấm xong chỉ nhận lại kết quả, không gọi Gemini lần nữa. Gán cùng một MongoDB credential cho 4 node: **Đánh dấu đang xử lý**, **Tìm lần gửi trước**, **Đánh dấu đã xử lý**, **Bỏ đánh dấu khi lỗi**.
- **Mốc đồ án** và **FAQ**: backend gửi mã ngẫu nhiên và không tự gửi lại, nên chưa cần.
- **Đăng ký học phần**, **điểm danh offline** và **cảnh báo học vụ** đã có bộ node này (mỗi file 24 node). Mã chống trùng lần lượt là `course-registration:<Idempotency-Key>`, `attendance-offline-sync:<Idempotency-Key>` và `academic-warning-alert:academic-warning:<MSSV>:<ngày quét>`. Khi gọi đăng ký trực tiếp không kèm `Idempotency-Key`, backend tạo mã ngẫu nhiên: vẫn chặn được lần gửi lại tự động của backend, nhưng không chặn được hai lần bấm riêng.

### Ba workflow đăng ký học phần, điểm danh, cảnh báo học vụ

Sau khi import, gán cùng một MongoDB credential cho 4 node: **Đánh dấu đang xử lý**, **Tìm lần gửi trước**, **Đánh dấu đã xử lý**, **Bỏ đánh dấu khi lỗi**. Credential Postgres và Gmail giữ như cũ.

Luồng xử lý:

1. Sau khi kiểm tra chữ ký, **Chuẩn bị chống trùng** và **Đánh dấu đang xử lý** giữ chỗ cho mã. Sai chữ ký hoặc thiếu dữ liệu ở bước kiểm tra thì trả lỗi luôn, không ghi gì vào `n8n_deliveries`.
2. Mã đã có thì đi nhánh **Lần trước ra sao?**: đã xong → trả đúng mã HTTP và nội dung lần đầu; đang xử lý → 409 `delivery_in_progress`; không đọc được MongoDB → 503.
3. Mọi nhánh kết thúc (thành công, lỗi nghiệp vụ, lỗi hệ thống) đi qua **Chuẩn bị phản hồi**. Node này tính mã HTTP và nội dung giống node phản hồi cũ, rồi quyết định:
   - Đã có tác dụng phụ (đăng ký thành công, đã ghi điểm danh, đã gửi email cảnh báo) → **Đánh dấu đã xử lý**, lưu kết quả 7 ngày.
   - Chưa làm gì (thiếu dữ liệu, hết chỗ, lỗi cơ sở dữ liệu) → **Bỏ đánh dấu khi lỗi**, để lần gửi lại được xử lý lại. Ví dụ lớp hết chỗ thì lần gửi sau vẫn có cơ hội đăng ký khi có chỗ trống.

Thay đổi hành vi so với bản trước:

- Điểm danh: các bước Postgres và Code trước đây lỗi là dừng workflow (n8n trả 500). Nay chúng đi nhánh lỗi, trả 503 và bỏ đánh dấu, nên backend gửi lại được an toàn.
- Cảnh báo học vụ: nếu email cho cố vấn đã gửi mà email cho sinh viên hoặc bước ghi nhật ký lỗi, workflow trả 200 với `partial: true` và ghi là đã xử lý. Gửi lại sẽ không gửi email cho cố vấn lần nữa. Xem thực thi lỗi trong n8n để gửi bù cho sinh viên nếu cần.
- Đăng ký học phần: các node Postgres và Code giữ nguyên cách xử lý lỗi; email xác nhận chạy sau khi đã ghi kết quả.

Kiểm thử trên n8n 2.41.7 và MongoDB tạm (cần Docker; node Postgres/Gmail được thay bằng node giả lập):

```sh
node scripts/test-n8n-dedupe.mjs
```

### Ghép vào workflow khác

1. Import `templates/delivery-dedupe.json` để xem mẫu, chọn MongoDB credential cho các node MongoDB.
2. Chỉ sao chép nhóm 12 node chống trùng vào workflow cần áp dụng. File mẫu có 18 node: 12 node chống trùng và 6 node minh họa dùng webhook, xác thực, xử lý và phản hồi riêng. Nhóm cần sao chép gồm 8 node từ **Chuẩn bị chống trùng** đến các node trả 200/409/503, cùng **Chuẩn bị đánh dấu xong**, **Đánh dấu đã xử lý**, **Bỏ đánh dấu khi lỗi** và **Trả 502 cho gửi lại**.
3. Trong **Chuẩn bị chống trùng**: đổi `SCOPE` thành tên riêng của workflow (ví dụ `attendance-offline-sync`) và đổi tên node webhook trong `$('Nhận sự kiện')` cho khớp.
4. Nối sau bước kiểm tra HMAC: chữ ký hợp lệ → **Chuẩn bị chống trùng**; nhánh "lần đầu" của **Lần đầu nhận?** → bước xử lý đầu tiên của bạn.
5. Bước cuối thành công → **Chuẩn bị đánh dấu xong** → **Đánh dấu đã xử lý** → node trả lời 200. Trong **Chuẩn bị đánh dấu xong**, đặt `response` bằng đúng nội dung workflow trả về (ví dụ `ack_token` của điểm danh) để lần gửi trùng nhận lại y nguyên.
6. Với mỗi bước có thể lỗi (HTTP, ghi dữ liệu, gửi email): Settings → On Error → *Continue (using error output)*, nối đầu ra lỗi vào **Bỏ đánh dấu khi lỗi**.

Kiểm tra chữ ký: backend gửi `x-signature: sha256=<hex>`. Mã kiểm tra HMAC trong workflow Bài nộp chấp nhận cả dạng có và không có tiền tố `sha256=`.

Trước khi Publish, dùng `db.n8n_deliveries.getIndexes()` để xác nhận `deliveryId_1` có `unique: true` và `expiresAt_1` có `expireAfterSeconds: 0`. Trên dữ liệu kiểm thử, gửi cùng sự kiện hai lần với cùng `X-Delivery-Id`. Lần thứ hai phải chạy node **Trả kết quả lần trước**, bỏ qua các bước xử lý nghiệp vụ.

