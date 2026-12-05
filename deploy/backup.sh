#!/usr/bin/env bash
# Sao lưu MongoDB và dữ liệu n8n của stack Docker Compose.
#
#   deploy/backup.sh [thư-mục-lưu]      # mặc định ./backups, giữ 14 bản gần nhất
#
# Chạy từ thư mục gốc repo trên máy chủ. Cron hằng ngày lúc 2 giờ sáng, ví dụ:
#   0 2 * * * cd /srv/vku && deploy/backup.sh /srv/vku-backups >> /var/log/vku-backup.log 2>&1
#
# Bản sao lưu n8n gồm cả khóa mã hóa credential (config) nên phải giữ kín như .env.
# Chép thư mục sao lưu ra ngoài máy chủ (object storage, máy khác); sao lưu nằm cùng
# máy với dữ liệu thì mất máy là mất cả hai.
set -euo pipefail

OUT_DIR="${1:-./backups}"
KEEP="${KEEP_BACKUPS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
DEST="$OUT_DIR/$STAMP"
compose() { docker compose "$@"; }

umask 077
mkdir -p "$DEST"

echo "[$(date -Is)] MongoDB → $DEST/mongo.archive.gz"
compose exec -T vku-mongo mongodump --archive --gzip --quiet > "$DEST/mongo.archive.gz"

echo "[$(date -Is)] n8n: workflow và credential (đã mã hóa)"
compose exec -T vku-n8n sh -ec '
  rm -rf /tmp/vku-backup && mkdir -p /tmp/vku-backup
  n8n export:workflow --all --output=/tmp/vku-backup/workflows.json >/dev/null
  n8n export:credentials --all --output=/tmp/vku-backup/credentials.json >/dev/null
  tar -czf - -C /tmp/vku-backup . && rm -rf /tmp/vku-backup
' > "$DEST/n8n-export.tar.gz"

echo "[$(date -Is)] n8n: toàn bộ thư mục dữ liệu (CSDL, khóa mã hóa)"
compose exec -T vku-n8n tar -czf - -C /home/node/.n8n . > "$DEST/n8n-data.tar.gz"

# Kiểm tra nhanh: file rỗng nghĩa là lệnh trên hỏng âm thầm.
for f in "$DEST"/*; do
  [ -s "$f" ] || { echo "Lỗi: $f rỗng" >&2; exit 1; }
done

# Xóa bản cũ, giữ $KEEP bản mới nhất.
ls -1d "$OUT_DIR"/*/ 2>/dev/null | sort | head -n -"$KEEP" | xargs -r rm -rf

echo "[$(date -Is)] Xong: $DEST ($(du -sh "$DEST" | cut -f1))"
