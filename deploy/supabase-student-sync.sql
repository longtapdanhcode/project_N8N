-- Đồng bộ bảng public.students từ Supabase sang MongoDB của backend.
--
-- Chạy một lần trong Supabase → SQL Editor, SAU KHI:
--   1. backend/.env trên máy chủ có SUPABASE_WEBHOOK_SECRET (32 ký tự trở lên);
--   2. Caddyfile đang dùng đã bỏ ghi chú khối handle /api/v1/internal/sync/*;
--   3. đã tạo 2 secret trong Vault (Project Settings → Vault, hoặc chạy lệnh dưới):
--        select vault.create_secret('https://app.vkuai.id.vn/api/v1/internal/sync/supabase-student', 'vku_sync_url');
--        select vault.create_secret('<giá trị SUPABASE_WEBHOOK_SECRET>', 'vku_sync_secret');
--      Không ghi khóa vào file này hay commit nó.
--
-- Không dùng Database Webhooks có sẵn của Supabase: khi xóa, webhook đó gửi
-- record = null và backend trả 400. Trigger này gửi bản ghi cũ trong record.
--
-- Gửi bằng pg_net, chạy bất đồng bộ sau khi giao dịch xong, nên backend chậm
-- hoặc lỗi không chặn việc ghi vào Supabase. Xem lỗi gửi:
--   select status_code, error_msg, created from net._http_response order by created desc limit 20;
--
-- Gỡ bỏ:
--   drop trigger if exists vku_student_sync on public.students;
--   drop function if exists public.vku_notify_student_sync();

create extension if not exists pg_net with schema extensions;

create or replace function public.vku_notify_student_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sync_url text;
  sync_secret text;
begin
  select decrypted_secret into sync_url from vault.decrypted_secrets where name = 'vku_sync_url';
  select decrypted_secret into sync_secret from vault.decrypted_secrets where name = 'vku_sync_secret';
  if sync_url is null or sync_secret is null then
    raise warning 'vku_student_sync: thiếu secret vku_sync_url hoặc vku_sync_secret trong Vault';
    return null;
  end if;

  perform net.http_post(
    url := sync_url,
    body := jsonb_build_object(
      'type', tg_op,
      'table', tg_table_name,
      'schema', tg_table_schema,
      'record', case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end,
      'old_record', case when tg_op = 'INSERT' then null else to_jsonb(old) end
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret', sync_secret
    ),
    timeout_milliseconds := 5000
  );
  return null;
end;
$$;

revoke all on function public.vku_notify_student_sync() from public, anon, authenticated;

drop trigger if exists vku_student_sync on public.students;
create trigger vku_student_sync
  after insert or update or delete on public.students
  for each row execute function public.vku_notify_student_sync();
