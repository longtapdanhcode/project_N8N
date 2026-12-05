#!/usr/bin/env bash
# Khôi phục gói do deploy/handover-export.sh tạo lên máy mới (lần đầu cài).
#
#   deploy/handover-import.sh <thư-mục-gói>
#
# Chạy trong repo vừa clone, trước khi chạy stack lần nào. Script chép khóa,
# khôi phục MongoDB, Redis, n8n rồi dừng lại; sau đó điền APP_DOMAIN và
# CLOUDFLARE_TUNNEL_TOKEN trong .env và chạy stack (xem deploy/README.md).
set -euo pipefail

SRC="${1:?Cách dùng: deploy/handover-import.sh <thư-mục-gói>}"
SRC="$(cd "$SRC" && pwd)"
cd "$(dirname "$0")/.."

for f in root.env backend.env mongo.archive.gz redis-data.tar.gz n8n-data.tar.gz; do
  [ -s "$SRC/$f" ] || { echo "Lỗi: gói thiếu $f" >&2; exit 1; }
done
if [ -e .env ] || [ -e backend/.env ]; then
  echo "Lỗi: đã có .env hoặc backend/.env. Script chỉ dùng cho máy mới; đổi tên chúng nếu muốn ghi đè." >&2
  exit 1
fi

umask 077
cp "$SRC/root.env" .env
cp "$SRC/backend.env" backend/.env
chmod 600 .env backend/.env

# Volume Redis và n8n phải còn trống: nếu stack đã chạy trước đó, dữ liệu mới sẽ trộn với dữ liệu cũ.
for svc in vku-redis:/data vku-n8n:/home/node/.n8n; do
  name="${svc%%:*}"; dir="${svc#*:}"
  if [ -n "$(docker compose run --rm --no-deps -T --entrypoint ls "$name" -A "$dir")" ]; then
    echo "Lỗi: dữ liệu $name đã có sẵn. Chỉ khôi phục lên máy chưa chạy stack." >&2
    exit 1
  fi
done

echo "Khôi phục Redis"
docker compose run --rm --no-deps -T --entrypoint tar vku-redis -xzf - -C /data < "$SRC/redis-data.tar.gz"

echo "Khôi phục n8n (workflow, credential, khóa mã hóa)"
docker compose run --rm --no-deps -T --entrypoint tar vku-n8n -xzf - -C /home/node/.n8n < "$SRC/n8n-data.tar.gz"

echo "Khôi phục MongoDB"
docker compose up -d --wait vku-mongo >/dev/null
docker compose exec -T vku-mongo mongorestore --archive --gzip --drop --quiet < "$SRC/mongo.archive.gz"
docker compose stop vku-mongo >/dev/null

echo "Xong. Tiếp theo: điền APP_DOMAIN, CLOUDFLARE_TUNNEL_TOKEN, COMPOSE_FILE trong .env rồi chạy docker compose up -d --build."
