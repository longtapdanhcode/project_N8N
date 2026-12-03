# Kiểm tra cấu hình và triển khai

Các bước dưới đây dành cho người quản lý môi trường chạy. Ghi kết quả đạt, lỗi hoặc đang chờ cho từng mục và lưu số lượt thực thi để đối chiếu. Chỉ ghi tên biến, trạng thái và thông báo lỗi đã ẩn dữ liệu nhạy cảm.

## B1. Khóa và quy tắc GitHub

1. **B1.1 — Thay khóa webhook.** Sinh khóa ngẫu nhiên 32 byte bằng `openssl rand -hex 32` trong terminal riêng. Lưu vào nơi quản lý bí mật của môi trường.
2. **B1.2 — Đồng bộ thời điểm áp dụng.** Chọn khoảng bảo trì, cập nhật `WEBHOOK_SECRET` cho backend và n8n, rồi khởi động lại hai tiến trình. Sau đó kiểm tra một yêu cầu hợp lệ qua backend, kiểm tra chữ ký cũ bị từ chối trên môi trường thử và thu hồi bản cấu hình chứa khóa cũ.
3. **B1.3 — Kiểm tra cấu hình.** `AUTH_SESSION_SECRET` thuộc cổng web. `PORTAL_API_KEY` phải giống nhau ở cổng web và backend. `WEBHOOK_SECRET` phải giống nhau ở backend và n8n. `N8N_INTERNAL_API_KEY` tại backend phải khớp với credential Header Auth cùng chức năng trong n8n. Đối chiếu các biến ở đúng nơi khởi chạy dịch vụ.
4. **B1.4 — Bảo vệ main.** Người có quyền quản trị chốt quy tắc trong Settings của GitHub. Có thể chặn xóa nhánh và force push trong khi nhóm vẫn push trực tiếp. Nếu nhóm chuyển sang quy trình PR, dùng quy tắc yêu cầu PR và các job CI đạt trước khi merge.

## B2. Dịch vụ ngoài

1. **B2.1 — Supabase.** Đối chiếu `SUPABASE_URL` với Project URL trong dashboard, kiểm tra dự án đang hoạt động và phân giải DNS từ nơi chạy backend. Sau khi DNS ổn, xác nhận quyền truy cập và migration `hybrid_search_rrf` trên dự án thử.
2. **B2.2 — Thông báo đẩy.** Tạo một bộ khóa bằng `npx web-push generate-vapid-keys`. Cấu hình `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` và `VAPID_SUBJECT` theo `backend/.env.example`. Kiểm tra bằng tài khoản thử đã bật thông báo.
3. **B2.3 — Khung giờ học.** Lấy giờ từ lịch được nhà trường công bố và nhập `TIMETABLE_PERIODS` dưới dạng mảng JSON với mỗi phần tử là `"HH:MM-HH:MM"`. Đối chiếu ít nhất một lớp buổi sáng và một lớp buổi chiều trên giao diện.
4. **B2.4 — Kiểm thử tích hợp.** Thực hiện sau B3. Trước khi chạy, đọc cấu hình và nguồn dữ liệu của [script tổng](../scripts/test-all-e2e.mjs). Dùng bản sao dữ liệu, tài khoản thử, dự án Supabase thử và hộp thư thử. Script có bước đăng ký lớp, ghi điểm danh và gửi thông báo. Chạy ca Bài nộp riêng bằng `node scripts/test-n8n-ai-e2e.mjs assignment` trên stack local đã được chuẩn bị. Ghi kết quả cho từng luồng cùng lượt thực thi n8n tương ứng.

## B3. Workflow n8n

1. **B3.1 — Index MongoDB.** Khi backend đã khởi động trên đúng database, dùng `db.n8n_deliveries.getIndexes()` trong `mongosh`. Xác nhận `deliveryId_1` có `unique: true` và `expiresAt_1` có `expireAfterSeconds: 0`.
2. **B3.2 — FAQ.** Kiểm thử A2.6 theo [tài liệu workflow](../n8n/README.md#kiểm-thử-chữ-ký-faq). Import [bản FAQ 15 node](../n8n/faq-agent-12-nodes.json) vào môi trường thử và gắn đúng credential Gemini lẫn Supabase. Kiểm tra chữ ký và phản hồi thực trước khi publish. Khi đổi sang bản mới, giữ một workflow đã publish cho mỗi đường dẫn webhook.
3. **B3.3 — Bài nộp.** Đối chiếu [bản 24 node](../n8n/VKU%20-%20Assignment%20Analyzed%20%2812%20nodes%29.json), hoàn tất B3.5–B3.6 và kiểm tra phản hồi AI, thông báo đã lưu và xử lý lần gửi trùng trước khi publish.
4. **B3.4 — Đồ án.** Đối chiếu [bản 12 node](../n8n/thesis-milestone-12-nodes.json), hoàn tất B3.5–B3.6 và kiểm tra mốc đã hoàn thành có phản hồi.
5. **B3.5 — Header Auth.** Gắn credential `x-internal-api-key` cho API nội bộ của backend và `x-goog-api-key` cho Gemini. FAQ còn cần Custom Auth cho Supabase. Chi tiết nằm trong [cấu hình n8n](../n8n/README.md#cấu-hình-n8n-trên-linux).
6. **B3.6 — MongoDB credential.** Bài nộp có bốn node MongoDB chống trùng. Đồ án có một node đọc đồ án. Cả hai workflow phải trỏ đúng database ở môi trường đó.
7. **B3.7 — Bàn giao template.** Chia sẻ [template chống trùng](../n8n/templates/delivery-dedupe.json) và [hướng dẫn ghép node](../n8n/README.md#chống-trùng-theo-x-delivery-id) cho nhóm phụ trách Điểm danh, Đăng ký học phần và Cảnh báo học vụ. Đề nghị mỗi nhóm kiểm thử việc gửi lại cùng mã trên môi trường thử và ghi lại rằng lần sau nhận kết quả cũ.
