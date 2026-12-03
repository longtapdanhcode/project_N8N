# Kiểm toán kiến trúc và vận hành

Tài liệu này tóm tắt kiến trúc, hợp đồng API và giới hạn vận hành đang thể hiện trong repo. Kết quả trên GitHub Actions và kết quả triển khai vào một môi trường cụ thể cần được kiểm tra riêng.

## Thành phần hệ thống

| Thành phần | Vai trò |
|---|---|
| [Cổng web](front/) | Next.js phục vụ đăng nhập và giao diện giảng viên tại `/teacher`. Các route `/api` xác thực phiên, phân vai và chuyển tiếp yêu cầu đến backend. |
| [Cổng sinh viên](student-pwa/) | React và Vite. Bản tích hợp được phục vụ tại `/student/` cùng cổng web. IndexedDB lưu dữ liệu ngoại tuyến và hàng đợi điểm danh. |
| [Backend](backend/) | NestJS cung cấp API nghiệp vụ. MongoDB lưu hồ sơ, bài nộp, đồ án và lịch sử hội thoại. Redis và BullMQ xử lý bài tập bất đồng bộ. |
| [Supabase](backend/supabase/migrations/) | PostgreSQL lưu dữ liệu học vụ và tài liệu tra cứu. Migration tìm kiếm kết hợp pgvector với tìm kiếm văn bản. |
| [Workflow n8n](n8n/README.md) | Nhận sự kiện từ backend, xác thực chữ ký, gọi dịch vụ AI và gửi kết quả về khi cần. |
| [Docker Compose](docker-compose.yml) | Cấu hình stack tự chạy và kết nối nội bộ. Các thiết lập của một môi trường cụ thể được cấp qua biến môi trường. |

Trình duyệt sử dụng API cùng origin của cổng web. Cổng xác định vai trò và MSSV từ phiên đăng nhập rồi gửi yêu cầu backend qua cổng nội bộ. Bản PWA chạy độc lập chỉ dùng dữ liệu minh họa khi bật chế độ mock.

## API nghiệp vụ

Các đường dẫn dưới đây là route của NestJS. Route cổng web dành cho sinh viên áp dụng phiên và quyền truy cập trước khi chuyển tiếp.

| API | Dữ liệu và hành vi chính |
|---|---|
| `POST /auth/login` | Xác thực người dùng. Cổng tạo phiên từ kết quả backend. |
| `GET /students`, `GET /students/:id`, `GET /students/:id/timetable` | Đọc danh sách sinh viên, hồ sơ và thời khóa biểu cá nhân. Bộ lọc danh sách xử lý từ khóa theo nghĩa đen. |
| `GET /courses`, `GET /class-sections`, `POST /course-registration/register` | Đọc môn học và lớp học phần. Yêu cầu đăng ký chuyển sang workflow xử lý đăng ký. |
| `POST /attendance/offline-sync`, `GET /attendance/history`, `GET /attendance/records` | Đồng bộ lô điểm danh theo MSSV và lớp học phần, đọc lịch sử hoặc bản ghi quản trị. PWA giữ lô chưa được xác nhận và dùng lại mã gửi khi thử lại. |
| `POST /faq/ask` | Chuẩn hóa câu hỏi và thông tin hội thoại, rồi gửi sự kiện `FAQ_QUESTION` sang n8n. |
| `POST /submissions`, `GET /submissions/:id` | Xếp bài vào hàng đợi AI, trả mã bài nộp và token đọc kết quả. |
| `GET /theses`, `PATCH /theses/:id/milestones/:milestoneId` | Đọc đồ án và cập nhật trạng thái mốc. Workflow đánh giá mốc trả phản hồi về backend. |
| `POST /documents/ingest-text`, `POST /documents/ingest-file`, `GET /documents` | Quản lý tài liệu dùng trong truy xuất FAQ. |
| `POST /api/v1/internal/sync/supabase-student` | Nhận cập nhật sinh viên từ Supabase. Endpoint sử dụng khóa đồng bộ riêng. |

API nội bộ của workflow Bài nộp và Đồ án dùng header `x-internal-api-key`. Xem chi tiết route và dữ liệu mẫu trong [tài liệu n8n](n8n/README.md#api-và-dữ-liệu-kiểm-thử).

## Luồng AI và điểm danh

- **FAQ:** Workflow 15 node xác thực HMAC từ body gốc và kiểm tra loại sự kiện trước khi tạo embedding, tra cứu tài liệu trên Supabase và gọi Gemini để trả lời. Chữ ký thiếu hoặc sai trả HTTP 401.
- **Bài nộp:** Workflow 24 node đọc bài qua API nội bộ, gọi Gemini và lưu nhận xét. Các node MongoDB dùng mã `X-Delivery-Id` để trả lại kết quả đã lưu khi gặp lần gửi trùng. Backend có thể gửi thông báo đẩy khi cấu hình VAPID.
- **Đồ án:** Workflow 12 node xác thực sự kiện mốc, tìm đồ án trong MongoDB rồi phân tích mốc đã hoàn thành. Kết quả được gửi lại API nội bộ.
- **Điểm danh:** PWA gắn phiếu với MSSV và lớp học phần, lưu ngoại tuyến rồi đồng bộ khi có mạng. Backend dùng cùng mã gửi khi thử lại. Việc chống trùng trên workflow đang chạy cần được xác nhận lúc triển khai.

## Điều kiện vận hành và kiểm thử

- Cổng web, backend và n8n cần cấu hình đúng các khóa tương ứng. Có thể xem tên và vai trò của khóa trong các file `.env.example`. Chỉ cấp giá trị thật qua cấu hình môi trường.
- FAQ phụ thuộc vào credential Gemini, Supabase, hàm `hybrid_search_rrf`, dữ liệu tài liệu và embedding tương thích. Kiểm tra tài khoản dịch vụ trước khi nghiệm thu.
- Workflow đã publish có thể khác file JSON trong repo. Đối chiếu phiên bản đang chạy, đúng credential, index MongoDB và cả luồng gửi lại trước khi chuyển lưu lượng.
- [GitHub Actions](.github/workflows/ci.yml) chạy build, test và kiểm tra phụ thuộc theo từng thành phần. CI dùng dữ liệu thử và dịch vụ giả lập ở các bài kiểm tra liên quan. Kiểm thử tích hợp với dịch vụ thật cần một môi trường được chuẩn bị riêng.
- Các báo cáo audit trước khi gộp vẫn có trong lịch sử Git. Kết luận và số liệu kiểm thử cũ chỉ áp dụng cho phiên bản tại thời điểm lập báo cáo.
