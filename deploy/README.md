# Triển khai public

Chạy nguyên stack Docker Compose của repo trên một máy chủ Linux, thêm Caddy đứng trước. Chỉ Caddy nhận request từ Internet; cổng 3000, backend, MongoDB, Redis và n8n không mở ra ngoài.

Bắt buộc dùng HTTPS: PWA offline (Service Worker), thông báo đẩy và cookie phiên `Secure` chỉ chạy trên HTTPS.

## Chọn một trong hai cách

| | VPS có IP công khai | Cloudflare Tunnel |
|---|---|---|
| File thêm | `deploy/compose.https.yml` | `deploy/compose.tunnel.yml` |
| HTTPS | Caddy tự xin Let's Encrypt | Cloudflare cấp |
| Cổng mở trên máy | 22, 80, 443 | Chỉ 22 (hoặc không cổng nào) |
| DNS | Bản ghi A về IP máy chủ | Nameserver chuyển sang Cloudflare |
| Hợp khi | VPS thường | Máy sau NAT, máy ở trường, hoặc VPS không muốn mở cổng |

Hai cách dùng chung `docker-compose.prod.yml`. File này:
- bỏ cổng 3000 ra máy, vì Docker ghi luật iptables vượt qua UFW;
- bật `TRUST_PROXY` cho giới hạn đăng nhập theo IP;
- chỉ cho Code node của n8n dùng module `crypto`.

Chạy trên máy cá nhân bật 24/7 (máy Windows dùng WSL 2) thì làm theo [HUONG-DAN-MAY-WINDOWS.md](HUONG-DAN-MAY-WINDOWS.md), không cần các mục 1–4 bên dưới.

## Yêu cầu

- Ubuntu 24.04, 2 vCPU, **4 GB RAM** (build Next.js dễ hết bộ nhớ với 2 GB), 40 GB SSD trở lên, thêm swap 2–4 GB.
- Docker Engine và Docker Compose 2.24 trở lên.
- Tên miền, ví dụ `gtavi.id.vn`, ứng dụng chạy ở `app.gtavi.id.vn`.

## 1. Chuẩn bị máy chủ

```sh
sudo apt update && sudo apt -y upgrade
sudo apt -y install ufw fail2ban unattended-upgrades
sudo ufw allow OpenSSH
# Chỉ với cách VPS có IP công khai:
sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp
sudo ufw enable
```

Đăng nhập SSH bằng khóa, tắt đăng nhập bằng mật khẩu và tài khoản root. Cài Docker theo hướng dẫn chính thức cho Ubuntu.

## 2. Mã nguồn và khóa

```sh
git clone https://github.com/longtapdanhcode/project_N8N.git /srv/vku && cd /srv/vku
cp .env.example .env
cp backend/.env.example backend/.env
chmod 600 .env backend/.env
```

Sinh mỗi khóa một giá trị riêng bằng `openssl rand -hex 48`.

- `.env`: `AUTH_SESSION_SECRET`, `PORTAL_API_KEY`, `WEBHOOK_SECRET` (khóa mới), `N8N_INTERNAL_API_KEY`, `APP_DOMAIN=app.gtavi.id.vn`. Dùng Tunnel thì thêm `CLOUDFLARE_TUNNEL_TOKEN`.
- `backend/.env`: Gemini, Supabase, VAPID (`VAPID_SUBJECT=https://app.gtavi.id.vn` hoặc `mailto:` hộp thư quản trị), `TIMETABLE_PERIODS`, `PORTAL_API_KEY` giống `.env`.

## 3. Chạy

### Cách A: VPS có IP công khai

Trỏ bản ghi DNS `A app <IP máy chủ>` (thêm `AAAA` nếu có IPv6), chờ phân giải xong rồi chạy:

```sh
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f deploy/compose.https.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f deploy/compose.https.yml logs -f caddy
```

Chờ dòng `certificate obtained successfully`. Nếu tên miền đã dùng Cloudflare, để bản ghi ở chế độ **DNS only** (mây xám) để Caddy xin được chứng chỉ.

### Cách B: Cloudflare Tunnel

1. Chuyển nameserver của tên miền sang Cloudflare.
2. Cloudflare Zero Trust → Networks → Tunnels → tạo tunnel loại cloudflared, chép token vào `CLOUDFLARE_TUNNEL_TOKEN`.
3. Thêm Public Hostname: `app.gtavi.id.vn` → dịch vụ `HTTP`, địa chỉ `caddy:80`.
4. Chạy:

```sh
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f deploy/compose.tunnel.yml up -d --build
```

Caddy lấy IP người dùng từ header `CF-Connecting-IP` do Cloudflare ghi, vì phần đầu `X-Forwarded-For` có thể do trình duyệt tự đặt.

Để gõ lệnh ngắn hơn, đặt trong `.env`, ví dụ cho cách A:

```dotenv
COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml:deploy/compose.https.yml
```

Sau đó chỉ cần `docker compose up -d --build`.

## 4. Cấu hình n8n qua SSH tunnel

Trình soạn n8n chỉ mở trên `127.0.0.1` của máy chủ. Từ máy của bạn:

```sh
ssh -L 5678:127.0.0.1:5678 user@<máy-chủ>
```

Mở `http://localhost:5678`, tạo tài khoản chủ, import các workflow trong `n8n/`, tạo credential theo [n8n/README.md](../n8n/README.md) (MongoDB: `mongodb://vku-mongo:27017`, database `vku-ai-support`), rồi Publish.

## 5. Đồng bộ sinh viên từ Supabase (tùy chọn)

Mỗi lần thêm, sửa hoặc xóa một dòng trong bảng `students` của Supabase, trigger gửi sự kiện sang backend tại `/api/v1/internal/sync/supabase-student`, và backend cập nhật MongoDB. Xóa trên Supabase thì sinh viên chuyển sang `INACTIVE`, không mất dữ liệu.

Đường này đóng mặc định. Để bật:

1. Đặt `SUPABASE_WEBHOOK_SECRET` trong `backend/.env` bằng `openssl rand -hex 48`, rồi chạy lại backend.
2. Bỏ ghi chú khối `handle /api/v1/internal/sync/*` trong Caddyfile đang dùng, rồi chạy lại Caddy.
3. Trong Supabase → SQL Editor, tạo 2 secret Vault (thay giá trị thật, không lưu vào file):

   ```sql
   select vault.create_secret('https://app.gtavi.id.vn/api/v1/internal/sync/supabase-student', 'vku_sync_url');
   select vault.create_secret('<giá trị SUPABASE_WEBHOOK_SECRET>', 'vku_sync_secret');
   ```

4. Chạy toàn bộ [supabase-student-sync.sql](supabase-student-sync.sql) trong SQL Editor.
5. Thử: đổi `status` của một sinh viên trên Supabase, xem MongoDB đổi theo. Lỗi gửi nằm ở `net._http_response`.

Không dùng mục Database Webhooks có sẵn của Supabase: khi xóa, nó gửi `record = null` và backend trả 400.

## 6. Kiểm tra sau khi lên

- [ ] `https://app.<miền>` có ổ khóa; `http://` tự chuyển sang `https://`.
- [ ] `curl -m 5 http://<IP máy chủ>:3000` không kết nối được.
- [ ] Đăng nhập giảng viên và sinh viên được; cookie phiên có `Secure` và `HttpOnly`.
- [ ] Nhập sai mật khẩu 6 lần liên tiếp thì nhận 429, nhưng máy khác vẫn đăng nhập được (giới hạn theo IP đúng người).
- [ ] `/student/` cài được PWA, tắt mạng vẫn mở được.
- [ ] Nộp bài, hỏi FAQ, đăng ký học phần chạy được qua n8n.
- [ ] Từ máy ngoài, `nmap <IP máy chủ>` chỉ thấy 22, 80, 443 (cách A) hoặc chỉ 22 (cách B).

Danh sách đầy đủ ở [docs/deployment-verification.md](../docs/deployment-verification.md).

## 7. Sao lưu và cập nhật

Sao lưu MongoDB và dữ liệu n8n (chạy trên máy chủ Linux):

```sh
deploy/backup.sh /srv/vku-backups
```

Đặt cron hằng ngày như ghi chú đầu file `deploy/backup.sh` và chép thư mục sao lưu ra ngoài máy chủ. Bản sao lưu n8n có khóa mã hóa credential, giữ kín như `.env`. Thử khôi phục ít nhất một lần:

```sh
docker compose exec -T vku-mongo mongorestore --archive --gzip --drop < /srv/vku-backups/<thời-điểm>/mongo.archive.gz
```

Cập nhật mã nguồn:

```sh
git pull
docker compose up -d --build   # đã đặt COMPOSE_FILE như mục 3
```

## Máy cá nhân chạy 24/7

Máy Windows có Ubuntu trong WSL 2: làm theo [HUONG-DAN-MAY-WINDOWS.md](HUONG-DAN-MAY-WINDOWS.md), từ tạo Cloudflare Tunnel, chuyển dữ liệu bằng `deploy/handover-export.sh` và `deploy/handover-import.sh`, đến vận hành và gỡ lỗi.

Máy Linux hoặc macOS làm theo cùng các bước, chỉ khác: bỏ phần WSL; Linux cài Docker Engine và chạy `sudo systemctl enable docker`, `sudo systemctl mask sleep.target suspend.target hibernate.target`; macOS bật *Prevent automatic sleeping when the display is off* và *Start up automatically after a power failure* trong System Settings → Energy.
