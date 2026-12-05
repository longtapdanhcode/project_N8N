# Chạy hệ thống 24/7 trên máy Windows (Ubuntu trong WSL 2)

Hướng dẫn đưa VKU AI Student Support System lên `https://app.gtavi.id.vn`. Máy chạy là một máy Windows bật suốt ngày đêm, có Ubuntu 26.04 trong WSL 2. Đường truyền dùng Cloudflare Tunnel: máy chỉ kết nối ra Cloudflare, không cần IP tĩnh, không mở cổng trên router.

Có hai người làm:

| Ai | Làm phần |
|---|---|
| **Người giữ tên miền** (có tài khoản P.A Việt Nam của `gtavi.id.vn`, đang chạy hệ thống trên máy mình) | A |
| **Người giữ máy Windows** | B, C |

Thời gian: phần A khoảng 20 phút cộng thời gian chờ nameserver; phần B khoảng 1 giờ, phần lớn là chờ tải và build.

Web chỉ truy cập được khi máy Windows đang bật, có mạng và Docker Desktop đang chạy.

---

## A. Người giữ tên miền

### A1. Đưa tên miền về Cloudflare

1. Tạo tài khoản tại <https://dash.cloudflare.com/sign-up>, chọn gói **Free**.
2. **Add a domain** → nhập `gtavi.id.vn` → chọn gói Free → tiếp tục đến khi Cloudflare đưa ra **2 nameserver** (dạng `xxx.ns.cloudflare.com`).
3. Đăng nhập trang quản lý tên miền ở P.A Việt Nam → `gtavi.id.vn` → **Nameserver / DNS** → thay `ns1.dotvndns.vn` và `ns2.dotvndns.vn` bằng 2 nameserver của Cloudflare → lưu.
4. Quay lại Cloudflare, chờ tên miền chuyển sang **Active** (vài phút đến vài giờ, Cloudflare gửi email báo).

### A2. Tạo tunnel

1. Cloudflare → **Zero Trust** (lần đầu có thể phải chọn gói Free, không cần thẻ) → **Networks → Tunnels → Create a tunnel**.
2. Chọn loại **Cloudflared**, đặt tên, ví dụ `vku-may-windows` → **Save tunnel**.
3. Màn hình cài connector hiện lệnh có đoạn `--token eyJ...`. Chép **riêng chuỗi token** (bắt đầu bằng `eyJ`) vào file `cloudflare-token.txt`. **Không** chạy lệnh cài trên trang, Docker sẽ chạy connector.
4. **Next** → tab **Public Hostname** → **Add a public hostname**:
   - Subdomain: `app`
   - Domain: `gtavi.id.vn`
   - Service Type: `HTTP`
   - URL: `caddy:80`
5. **Save**. Tunnel hiện *Inactive* cho đến khi máy Windows chạy, đó là bình thường.

### A3. Đóng gói dữ liệu

Trên máy đang chạy hệ thống, trong thư mục repo:

```sh
git pull
deploy/handover-export.sh ~/vku-handover
```

Script dừng Redis và n8n vài giây để chép dữ liệu rồi tự chạy lại. Gói có 5 file: `root.env`, `backend.env`, `mongo.archive.gz`, `redis-data.tar.gz`, `n8n-data.tar.gz`.

Chép thư mục `~/vku-handover` và file `cloudflare-token.txt` vào **USB**, đưa tận tay người giữ máy.

> Gói chứa toàn bộ khóa bí mật của hệ thống, khóa Gemini, Supabase và khóa mã hóa credential của n8n (kể cả Gmail đã kết nối). Không gửi qua Zalo, Messenger, email hay Google Drive. Đưa xong thì xóa `~/vku-handover` trên máy mình.

---

## B. Người giữ máy Windows

### B1. Giữ máy luôn chạy

1. **Settings → System → Power & battery**: *Screen and sleep* → mọi mục **Sleep** đặt **Never** (cả khi cắm sạc). Tắt màn hình thì được, chỉ không cho máy ngủ.
2. Laptop: **Control Panel → Power Options → Choose what closing the lid does** → *When I close the lid* (cắm sạc): **Do nothing**.
3. **Settings → Windows Update → Advanced options → Active hours**: đặt khoảng giờ hệ thống hay được dùng (ví dụ 6:00–23:00) để Windows không tự khởi động lại trong khoảng đó.
4. Tự đăng nhập khi khởi động lại (Docker Desktop chỉ chạy sau khi có người đăng nhập):
   - Tải [Sysinternals Autologon](https://learn.microsoft.com/sysinternals/downloads/autologon) của Microsoft, chạy `Autologon64.exe`, nhập tài khoản Windows và mật khẩu, bấm **Enable**. Mật khẩu được Windows lưu mã hóa.
   - Khi rời máy, khóa màn hình bằng **Win + L** (không Sign out).
5. Máy bàn, tùy chọn: vào BIOS bật **Restore on AC Power Loss → Power On** để có điện lại thì máy tự bật.

### B2. Kiểm tra Ubuntu trong WSL 2

Mở **PowerShell**:

```powershell
wsl -l -v
```

Phải thấy bản Ubuntu (ví dụ `Ubuntu-26.04`) với **VERSION 2**. Ghi lại đúng tên ở cột NAME, phần C dùng tới. Nếu VERSION là 1:

```powershell
wsl --set-version Ubuntu-26.04 2
```

Chưa có Ubuntu thì cài bằng `wsl --install -d Ubuntu-26.04` (xem danh sách tên bằng `wsl -l -o`).

### B3. Cài Docker Desktop

1. Tải và cài Docker Desktop cho Windows tại <https://www.docker.com/products/docker-desktop/>. Khi cài, để chọn **Use WSL 2 instead of Hyper-V**.
2. Mở Docker Desktop:
   - **Settings → General**: bật **Start Docker Desktop when you sign in to your computer**.
   - **Settings → Resources → WSL integration**: bật công tắc cho bản Ubuntu ở B2 → **Apply & restart**.
3. **Không** cài thêm Docker bên trong Ubuntu (`apt install docker...`). WSL tự tắt Ubuntu khi đóng hết cửa sổ, kéo theo Docker trong đó; Docker Desktop thì giữ chạy nền.

Mở terminal **Ubuntu** (từ Start menu) và kiểm tra:

```sh
docker version          # phải có cả phần Client và Server
docker compose version  # 2.24 trở lên
```

Báo `command not found` hoặc không có Server: Docker Desktop chưa chạy hoặc chưa bật WSL integration cho đúng bản Ubuntu.

### B4. Cài Git

Trong terminal Ubuntu:

```sh
sudo apt update && sudo apt install -y git
```

> Từ đây mọi lệnh đều gõ trong **terminal Ubuntu**, không phải PowerShell hay CMD.

### B5. Lấy mã nguồn và khôi phục dữ liệu

Cắm USB. Ổ USB trong Ubuntu nằm dưới `/mnt` theo ký tự ổ đĩa của Windows (USB là ổ `D:` thì ở `/mnt/d`). Xem bằng `ls /mnt`.

```sh
cp -r /mnt/d/vku-handover ~/vku-handover && chmod 700 ~/vku-handover
git clone https://github.com/longtapdanhcode/project_N8N.git ~/vku
cd ~/vku
deploy/handover-import.sh ~/vku-handover
```

Thay `/mnt/d` nếu USB là ổ khác. Phải clone vào `~/vku` trong Ubuntu, **không** để trong `/mnt/c/...`: chạy chậm, và Git phía Windows có thể đổi xuống dòng làm script lỗi.

Script chép khóa thành `.env`, `backend/.env`, rồi khôi phục MongoDB, Redis và n8n. Kết thúc bằng dòng `Xong. Tiếp theo: ...`. Script từ chối chạy nếu máy đã có `.env` hoặc dữ liệu cũ của stack này.

### B6. Điền tên miền và token

```sh
nano ~/vku/.env
```

Tìm và sửa (hoặc thêm ở cuối nếu chưa có) 3 dòng, thay `<token>` bằng nội dung file `cloudflare-token.txt`:

```dotenv
APP_DOMAIN=app.gtavi.id.vn
CLOUDFLARE_TUNNEL_TOKEN=<token>
COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml:deploy/compose.tunnel.yml
```

Lưu bằng **Ctrl + O**, **Enter**, thoát bằng **Ctrl + X**. Sau đó xóa bản sao trên USB và trong Ubuntu:

```sh
rm -r ~/vku-handover
```

(rồi xóa thư mục `vku-handover` và file `cloudflare-token.txt` trên USB bằng File Explorer.)

### B7. Chạy

```sh
cd ~/vku
docker compose up -d --build
```

Lần đầu mất khoảng 10–20 phút để tải image và build. Xong thì kiểm tra:

```sh
docker compose ps
```

Phải thấy 7 dịch vụ: `caddy`, `cloudflared`, `vku-backend`, `vku-mongo`, `vku-n8n`, `vku-portal`, `vku-redis`, các dịch vụ có healthcheck ghi `(healthy)`.

```sh
docker compose logs cloudflared | tail -20
```

Phải có dòng `Registered tunnel connection`. Trên Cloudflare, tunnel chuyển sang **Healthy**.

### B8. Kiểm tra

| Kiểm tra | Mong đợi |
|---|---|
| Mở `https://app.gtavi.id.vn` (trên điện thoại dùng 4G cho chắc) | Trang đăng nhập, có ổ khóa |
| Đăng nhập giảng viên, mở **Sinh viên**, **Đồ án** | Có dữ liệu như trên máy cũ |
| Mở `https://app.gtavi.id.vn/student/`, đăng nhập sinh viên, hỏi một câu FAQ | AI trả lời |
| Trên máy Windows mở `http://localhost:5679` | Trình soạn n8n, đăng nhập bằng tài khoản chủ n8n cũ, thấy 6 workflow có hậu tố `(repo 05/12)` đang bật |
| `http://<IP-máy>:3000` từ máy khác trong mạng | **Không** vào được (cổng 3000 cố ý đóng) |

Báo cho người giữ tên miền khi mọi dòng đều đạt.

### B9. Người giữ tên miền tắt máy cũ

Khi máy Windows đã chạy ổn, trên máy cũ:

```sh
docker compose down
```

Để hai máy cùng chạy thì cả hai cùng gửi email cảnh báo học vụ, và dữ liệu mới sẽ tách làm hai nơi.

---

## C. Vận hành hằng ngày (người giữ máy Windows)

### Khởi động lại máy

Không cần làm gì: Windows tự đăng nhập, Docker Desktop tự chạy, các container tự chạy lại (`restart: unless-stopped`). Sau khoảng 2–3 phút web hoạt động lại. Kiểm tra bằng `cd ~/vku && docker compose ps`.

### Cập nhật mã nguồn

Khi nhóm merge thay đổi mới lên `main`:

```sh
cd ~/vku
git pull
docker compose up -d --build
```

Nếu thay đổi có workflow n8n mới (thư mục `n8n/`), làm thêm theo `n8n/README.md`.

### Sao lưu tự động hằng ngày

Tạo thư mục một lần trong Ubuntu: `mkdir -p ~/vku-backups`.

Trên Windows mở **Task Scheduler → Create Task**:

- **General**: tên `VKU backup`, chọn **Run only when user is logged on**.
- **Triggers → New**: Daily, 02:00.
- **Actions → New**: Program `wsl.exe`, Arguments (thay `Ubuntu-26.04` bằng tên ở B2):

  ```
  -d Ubuntu-26.04 -- bash -lc "cd ~/vku && deploy/backup.sh ~/vku-backups >> ~/vku-backups/backup.log 2>&1"
  ```

- **Conditions**: bỏ chọn *Start the task only if the computer is on AC power*.

Script giữ 14 bản gần nhất. Mỗi tuần chép thư mục `\\wsl$\Ubuntu-26.04\home\<tên-user>\vku-backups` (mở được bằng File Explorer) ra ổ ngoài hoặc USB. Bản sao lưu cũng chứa khóa bí mật, cất kỹ như gói bàn giao.

### Xem log và khởi động lại một dịch vụ

```sh
cd ~/vku
docker compose logs --tail 100 vku-backend    # hoặc vku-portal, vku-n8n, cloudflared
docker compose restart vku-backend
```

### Gmail báo cần kết nối lại

Mở `http://localhost:5679` **trên chính máy Windows** → **Credentials** → credential Gmail → **Reconnect** → đăng nhập Google. Phải làm trên máy này vì Google chỉ chấp nhận địa chỉ `http://localhost:5679/rest/oauth2-credential/callback`.

---

## Gỡ lỗi

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Trình duyệt báo Cloudflare **Error 1033** | Tunnel chưa nối | `docker compose logs cloudflared`; kiểm tra token trong `.env` đủ và không có dấu cách thừa; `docker compose up -d` |
| **502 Bad Gateway** | Cổng web chưa chạy xong hoặc lỗi | `docker compose ps`; chờ 1–2 phút sau khi khởi động; xem `docker compose logs vku-portal` |
| Không phân giải được `app.gtavi.id.vn` | Nameserver chưa chuyển xong, hoặc chưa thêm Public Hostname | Kiểm tra Cloudflare báo **Active** và hostname `app` ở A2 |
| `docker: command not found` trong Ubuntu | Docker Desktop chưa chạy hoặc chưa bật WSL integration | Làm lại B3 |
| Build báo hết bộ nhớ (`killed`, `exit code 137`) | WSL được cấp ít RAM | Tạo `C:\Users\<tên>\.wslconfig` gồm 2 dòng `[wsl2]` và `memory=6GB`, chạy `wsl --shutdown` trong PowerShell, mở lại Docker Desktop |
| `bad interpreter` hoặc `$'\r': command not found` khi chạy script | Repo bị clone bằng Git phía Windows | Xóa và clone lại trong Ubuntu như B5 |
| Script nhập báo đã có `.env` hoặc dữ liệu | Đã chạy stack hoặc đã nhập một lần | Đã nhập thành công thì bỏ qua và chạy tiếp B6. Muốn làm lại từ đầu: `docker compose down -v` (xóa hết dữ liệu trên máy này), xóa `.env` và `backend/.env`, rồi chạy lại B5 |
| Web chết sau một đêm | Máy ngủ, Windows Update khởi động lại mà không tự đăng nhập | Kiểm tra lại B1 |

Chi tiết kỹ thuật về cấu hình triển khai: [README.md](README.md).
