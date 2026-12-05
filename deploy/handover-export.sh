#!/usr/bin/env bash
# Đóng gói toàn bộ trạng thái đang chạy để chuyển sang máy khác:
# khóa (.env, backend/.env), MongoDB, Redis và n8n (workflow, credential, Gmail đã kết nối).
#
#   deploy/handover-export.sh <thư-mục-đích>
#
# Chạy từ máy đang có stack hoạt động. Redis và n8n dừng khoảng 10–30 giây để
# chép dữ liệu nhất quán, rồi tự chạy lại.
#
# Gói chứa toàn bộ khóa bí mật và khóa mã hóa credential của n8n: chỉ chuyển qua
# USB hoặc kênh mã hóa, không gửi qua chat/email, xóa bản sao khi chép xong.
set -euo pipefail

OUT="${1:?Cách dùng: deploy/handover-export.sh <thư-mục-đích>}"
cd "$(dirname "$0")/.."

for f in .env backend/.env; do
  [ -s "$f" ] || { echo "Lỗi: thiếu $f" >&2; exit 1; }
done
if [ -e "$OUT" ] && [ -n "$(ls -A "$OUT" 2>/dev/null)" ]; then
  echo "Lỗi: $OUT đã có dữ liệu, chọn thư mục trống" >&2
  exit 1
fi

umask 077
mkdir -p "$OUT"

echo "MongoDB → mongo.archive.gz"
docker compose exec -T vku-mongo mongodump --archive --gzip --quiet > "$OUT/mongo.archive.gz"

# Dừng Redis và n8n để chép file (AOF, SQLite) khi không có ghi dở; luôn chạy lại khi thoát.
restart_services() { docker compose start vku-redis vku-n8n >/dev/null; }
trap restart_services EXIT
docker compose stop vku-redis vku-n8n >/dev/null

echo "Redis → redis-data.tar.gz"
docker compose run --rm --no-deps -T --entrypoint tar vku-redis -czf - -C /data . > "$OUT/redis-data.tar.gz"

echo "n8n → n8n-data.tar.gz"
docker compose run --rm --no-deps -T --entrypoint tar vku-n8n -czf - -C /home/node/.n8n . > "$OUT/n8n-data.tar.gz"

cp .env "$OUT/root.env"
cp backend/.env "$OUT/backend.env"

for f in "$OUT"/*; do
  [ -s "$f" ] || { echo "Lỗi: $f rỗng" >&2; exit 1; }
done
echo "Xong: $OUT ($(du -sh "$OUT" | cut -f1)). Giữ kín như .env."
