# VKU AI Student Support System

## Cấu trúc
- backend/: do bạn khác viết, KHÔNG sửa. Đọc backend/, README.md, PROJECT_AUDIT.md để biết API và dạng dữ liệu thật.
- front/: Next.js cho Giảng viên/Admin; cổng chung 3000, đường dẫn /teacher.
- student-pwa/: Vite + React + TypeScript, PWA offline-first, phục vụ tại /student/ trên cổng 3000.
- Giữ cấu hình API hiện có; mock trong lib/mock.ts chỉ khi bật chế độ mock. Không đưa secret vào frontend.
- Giao diện tiếng Việt. Không commit file .env.

## Quy tắc thiết kế (bắt buộc)
Hướng D "Thân thiện": khung xanh lá đậm, nội dung trên tấm giấy kem bo tròn, đồng bộ đăng nhập, giảng viên và sinh viên. Trợ lý Hỏi VKU là trung tâm.
- Font Be Vietnam Pro cho nội dung tiếng Việt (tiêu đề 700–800); monospace chỉ cho MSSV, mã môn và giờ học.
- Token khung: --green: #0F5A3C; --green-2: #17704C; --green-3: #1F7F57; chữ trên nền xanh --on-green: #F6F1E6, --on-green-2: #BFD8C9.
- Token tấm giấy: --sheet: #FBF7EF; --surface: #FFFFFF; --raised: #F1EADC; --border: #E3DCCB; --text: #14231C; --muted: #56645C;
  --primary: #0F5A3C; --primary-soft: #E3EFE7; --primary-border: #B9D6C5; --danger: #B42318; --danger-soft: #FDECEA.
- Màu đào --peach: #FFB38A (hover #FFC5A5, chữ #3A1A08) chỉ cho hành động chính: gửi câu hỏi, đăng nhập, tab đang chọn trên điện thoại.
- Riêng ô Cảnh báo điểm danh dùng vàng: --warning: #6B4A00; --warning-soft: #FFF1C7; --warning-border: #F0D58A. Đỏ cho lỗi, cấm thi, xóa.
- Token nằm ở front/app/workspace.css (.teacher-portal) và student-pwa/src/style.css + workspace.css; sửa cả hai khi đổi.
- Header xanh với điều hướng dạng viên thuốc; trên điện thoại sinh viên dùng thanh tab dưới. Nội dung đặt trên tấm kem bo 24px.
- Thẻ bo 16px, nút và tab dạng viên thuốc, ô nhập bo 12px; viền 1px, khoảng cách theo lưới 4/8px. Không gradient, không glassmorphism, không bóng nặng, không card lồng card hay số liệu trang trí.
- Icon lucide-react nét mảnh; không emoji hoặc logo, nhận diện bằng tên "Học vụ VKU".
- Tiếng Việt ngắn gọn; dữ liệu mẫu giống thật, ghi rõ minh họa.
- Đủ trạng thái tải (skeleton), rỗng, lỗi; focus bàn phím rõ (viền xanh trên giấy, đào trên nền xanh), hỗ trợ reduced-motion.
- Số liệu tabular-nums; đảm bảo tương phản, không chỉ dùng màu báo trạng thái.
