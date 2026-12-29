-- Registro dos envios de teste do WhatsApp.
-- Sem policy e sem GRANT para anon: a tabela não aparece na API.
-- Só as funções abaixo gravam, e só com a sessão do salão studio-demo-evolua.

create table if not exists public.whatsapp_test_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.app_users (id) on delete cascade,
  notice_ref text not null,
  notice_title text not null,
  message text not null,
  status text not null,
  detail text not null default '',
  constraint whatsapp_test_log_status_check check (status in ('ok', 'erro')),
  constraint whatsapp_test_log_notice_ref_len check (char_length(notice_ref) between 1 and 200),
  constraint whatsapp_test_log_notice_title_len check (char_length(notice_title) between 1 and 200),
  constraint whatsapp_test_log_message_len check (char_length(message) between 1 and 4000),
  constraint whatsapp_test_log_detail_len check (char_length(detail) <= 1000)
);

create index if not exists whatsapp_test_log_business_created_idx
  on public.whatsapp_test_log (business_id, created_at desc);

create index if not exists whatsapp_test_log_user_idx
  on public.whatsapp_test_log (user_id);

alter table public.whatsapp_test_log enable row level security;

revoke all on table public.whatsapp_test_log from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on table public.whatsapp_test_log from service_role';
  end if;
end $$;

create or replace function public.app_whatsapp_teste_autorizar(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  bid uuid;
begin
  account := public.app_require_user(p_token);
  select business.id into bid
  from public.businesses as business
  where business.slug = 'studio-demo-evolua';
  if bid is null or account.business_id is distinct from bid then
    raise exception 'Este teste só existe no salão demo';
  end if;
  return jsonb_build_object('business_id', bid, 'user_id', account.id);
end;
$$;

create or replace function public.app_whatsapp_teste_registrar(
  p_token text,
  p_notice_ref text,
  p_notice_title text,
  p_message text,
  p_status text,
  p_detail text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed jsonb;
  notice_ref text := btrim(coalesce(p_notice_ref, ''));
  notice_title text := btrim(coalesce(p_notice_title, ''));
  body text := btrim(coalesce(p_message, ''));
  status text := btrim(coalesce(p_status, ''));
  detail text := coalesce(p_detail, '');
  saved_id uuid;
  saved_at timestamptz;
begin
  allowed := public.app_whatsapp_teste_autorizar(p_token);
  if char_length(notice_ref) < 1 or char_length(notice_ref) > 200
    or char_length(notice_title) < 1 or char_length(notice_title) > 200
    or char_length(body) < 1 or char_length(body) > 4000
    or char_length(detail) > 1000
    or status not in ('ok', 'erro') then
    raise exception 'Registro de teste inválido';
  end if;
  insert into public.whatsapp_test_log (
    business_id, user_id, notice_ref, notice_title, message, status, detail
  ) values (
    (allowed->>'business_id')::uuid,
    (allowed->>'user_id')::uuid,
    notice_ref,
    notice_title,
    body,
    status,
    detail
  )
  returning id, created_at into saved_id, saved_at;
  return jsonb_build_object('id', saved_id, 'created_at', saved_at);
end;
$$;

revoke all on function public.app_whatsapp_teste_autorizar(text) from public, anon, authenticated;
revoke all on function public.app_whatsapp_teste_registrar(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.app_whatsapp_teste_autorizar(text) to anon, authenticated;
grant execute on function public.app_whatsapp_teste_registrar(text, text, text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
