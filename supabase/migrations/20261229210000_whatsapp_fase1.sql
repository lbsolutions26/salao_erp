-- WhatsApp por salão.
-- As tabelas não entram na API: RLS ligado, sem policy e sem GRANT para anon.
-- Quem lê ou grava chama uma função security definer com o token da sessão.
-- O anon só recebe EXECUTE dessas funções, no mesmo modelo do resto do app.
-- O número de teste do salão demo é imposto no servidor local, não aqui.

create table if not exists public.whatsapp_connections (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  instance_name text not null,
  state text not null default 'disconnected',
  connected_number text not null default '',
  updated_at timestamptz not null default now(),
  constraint whatsapp_connections_instance_unique unique (instance_name),
  constraint whatsapp_connections_instance_name_check check (instance_name ~ '^[a-z0-9-]+$' and char_length(instance_name) between 3 and 80),
  constraint whatsapp_connections_state_check check (state in ('disconnected', 'connecting', 'connected')),
  constraint whatsapp_connections_number_len check (char_length(connected_number) <= 20)
);

create table if not exists public.whatsapp_templates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  position int not null default 0,
  name text not null,
  body text not null,
  updated_at timestamptz not null default now(),
  constraint whatsapp_templates_name_unique unique (business_id, name),
  constraint whatsapp_templates_name_len check (char_length(name) between 1 and 80),
  constraint whatsapp_templates_body_len check (char_length(body) between 1 and 2000)
);

create index if not exists whatsapp_templates_business_idx
  on public.whatsapp_templates (business_id, position, name);

create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  client_id text not null,
  direction text not null,
  body text not null,
  status text not null,
  detail text not null default '',
  created_by uuid references public.app_users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint whatsapp_messages_client_fkey
    foreign key (business_id, client_id)
    references public.clients (business_id, id)
    on delete cascade,
  constraint whatsapp_messages_direction_check check (direction in ('out', 'in')),
  constraint whatsapp_messages_status_check check (status in ('enviada', 'erro', 'recebida')),
  constraint whatsapp_messages_body_len check (char_length(body) between 1 and 4000),
  constraint whatsapp_messages_detail_len check (char_length(detail) <= 1000)
);

create index if not exists whatsapp_messages_client_idx
  on public.whatsapp_messages (business_id, client_id, created_at desc);

alter table public.whatsapp_connections enable row level security;
alter table public.whatsapp_templates enable row level security;
alter table public.whatsapp_messages enable row level security;

revoke all on table public.whatsapp_connections from public, anon, authenticated;
revoke all on table public.whatsapp_templates from public, anon, authenticated;
revoke all on table public.whatsapp_messages from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on table public.whatsapp_connections from service_role';
    execute 'revoke all on table public.whatsapp_templates from service_role';
    execute 'revoke all on table public.whatsapp_messages from service_role';
  end if;
end $$;

-- O salão demo continua na instância que já existe. Os outros ganham um nome estável.
create or replace function public.app_whatsapp_instancia(p_business uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when coalesce(business.slug, '') = 'studio-demo-evolua' then 'studioevo-teste'
    else 'sevo-' || replace(business.id::text, '-', '')
  end
  from public.businesses as business
  where business.id = p_business;
$$;

create or replace function public.app_whatsapp_contexto(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  member_role text;
  salon_slug text;
begin
  account := public.app_require_user(p_token);
  if account.business_id is null then
    raise exception 'Sem salão nesta conta';
  end if;
  select coalesce(business.slug, '') into salon_slug
  from public.businesses as business
  where business.id = account.business_id;
  member_role := coalesce(public.app_member_role(account.id), '');
  return jsonb_build_object(
    'user_id', account.id,
    'business_id', account.business_id,
    'slug', salon_slug,
    'member_role', member_role,
    'can_manage', account.role = 'dono' or member_role in ('owner', 'partner')
  );
end;
$$;

create or replace function public.app_whatsapp_autorizar(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx jsonb;
  bid uuid;
  inst text;
  row public.whatsapp_connections%rowtype;
begin
  ctx := public.app_whatsapp_contexto(p_token);
  bid := (ctx->>'business_id')::uuid;
  inst := public.app_whatsapp_instancia(bid);
  if inst is null or inst !~ '^[a-z0-9-]+$' then
    raise exception 'Instância de WhatsApp inválida';
  end if;
  insert into public.whatsapp_connections (business_id, instance_name)
  values (bid, inst)
  on conflict (business_id) do update
    set instance_name = excluded.instance_name,
        updated_at = case
          when public.whatsapp_connections.instance_name is distinct from excluded.instance_name then now()
          else public.whatsapp_connections.updated_at
        end;
  select * into row from public.whatsapp_connections where business_id = bid;
  return jsonb_build_object(
    'business_id', bid,
    'user_id', ctx->>'user_id',
    'slug', ctx->>'slug',
    'can_manage', (ctx->>'can_manage')::boolean,
    'instance_name', row.instance_name,
    'state', row.state,
    'connected_number', row.connected_number
  );
end;
$$;

create or replace function public.app_whatsapp_conexao(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  ctx jsonb;
  bid uuid;
  row public.whatsapp_connections%rowtype;
begin
  ctx := public.app_whatsapp_contexto(p_token);
  bid := (ctx->>'business_id')::uuid;
  select * into row from public.whatsapp_connections where business_id = bid;
  return jsonb_build_object(
    'state', coalesce(row.state, 'disconnected'),
    'connected_number', coalesce(row.connected_number, ''),
    'instance_name', coalesce(row.instance_name, public.app_whatsapp_instancia(bid)),
    'updated_at', row.updated_at,
    'can_manage', (ctx->>'can_manage')::boolean
  );
end;
$$;

create or replace function public.app_whatsapp_definir_conexao(
  p_token text,
  p_state text,
  p_number text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx jsonb;
  bid uuid;
  inst text;
  next_state text := btrim(coalesce(p_state, ''));
  next_number text := regexp_replace(coalesce(p_number, ''), '\D', '', 'g');
  row public.whatsapp_connections%rowtype;
begin
  ctx := public.app_whatsapp_contexto(p_token);
  if (ctx->>'can_manage')::boolean is distinct from true then
    raise exception 'Sem permissão para o WhatsApp deste salão';
  end if;
  perform public.app_must_write(account)
  from public.app_users as account
  where account.id = (ctx->>'user_id')::uuid;
  if next_state not in ('disconnected', 'connecting', 'connected') or char_length(next_number) > 20 then
    raise exception 'Conexão de WhatsApp inválida';
  end if;
  bid := (ctx->>'business_id')::uuid;
  inst := public.app_whatsapp_instancia(bid);
  if inst is null or inst !~ '^[a-z0-9-]+$' then
    raise exception 'Instância de WhatsApp inválida';
  end if;
  insert into public.whatsapp_connections (business_id, instance_name, state, connected_number, updated_at)
  values (bid, inst, next_state, next_number, now())
  on conflict (business_id) do update
    set instance_name = excluded.instance_name,
        state = excluded.state,
        connected_number = excluded.connected_number,
        updated_at = now();
  select * into row from public.whatsapp_connections where business_id = bid;
  return jsonb_build_object(
    'state', row.state,
    'connected_number', row.connected_number,
    'instance_name', row.instance_name,
    'updated_at', row.updated_at
  );
end;
$$;

create or replace function public.app_whatsapp_modelos(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx jsonb;
  bid uuid;
begin
  ctx := public.app_whatsapp_contexto(p_token);
  bid := (ctx->>'business_id')::uuid;
  perform pg_advisory_xact_lock(hashtext('whatsapp-modelos-' || bid::text));
  insert into public.whatsapp_templates (business_id, position, name, body)
  select bid, seed.position, seed.name, seed.body
  from (
    values
      (1, 'Confirmação de horário', 'Oi {nome}, confirmamos seu horário de {servico} em {data} às {hora}. Se precisar remarcar, responda esta mensagem.'),
      (2, 'Lembrete', 'Oi {nome}, lembrete: {servico} em {data} às {hora}. Te esperamos.'),
      (3, 'Aniversário', 'Oi {nome}, feliz aniversário! Quer reservar um horário de {servico}?'),
      (4, 'Retorno', 'Oi {nome}, já faz um tempo do seu {servico}. Quer marcar de novo?'),
      (5, 'Pós-atendimento', 'Oi {nome}, como ficou o {servico} de {data}? Se precisar, estamos por aqui.')
  ) as seed(position, name, body)
  where not exists (
    select 1 from public.whatsapp_templates as template where template.business_id = bid
  );
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', template.id,
      'name', template.name,
      'body', template.body
    ) order by template.position, template.name)
    from public.whatsapp_templates as template
    where template.business_id = bid
  ), '[]'::jsonb);
end;
$$;

create or replace function public.app_whatsapp_modelo_salvar(
  p_token text,
  p_id uuid,
  p_name text,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx jsonb;
  bid uuid;
  next_name text := btrim(coalesce(p_name, ''));
  next_body text := btrim(coalesce(p_body, ''));
  saved_id uuid;
begin
  ctx := public.app_whatsapp_contexto(p_token);
  if (ctx->>'can_manage')::boolean is distinct from true then
    raise exception 'Sem permissão para o WhatsApp deste salão';
  end if;
  perform public.app_must_write(account)
  from public.app_users as account
  where account.id = (ctx->>'user_id')::uuid;
  if char_length(next_name) < 1 or char_length(next_name) > 80
    or char_length(next_body) < 1 or char_length(next_body) > 2000 then
    raise exception 'Modelo inválido';
  end if;
  bid := (ctx->>'business_id')::uuid;
  update public.whatsapp_templates
    set name = next_name,
        body = next_body,
        updated_at = now()
    where id = p_id
      and business_id = bid
    returning id into saved_id;
  if saved_id is null then
    raise exception 'Modelo de outro salão';
  end if;
  return jsonb_build_object('id', saved_id, 'name', next_name, 'body', next_body);
exception
  when unique_violation then
    raise exception 'Já existe um modelo com esse nome';
end;
$$;

create or replace function public.app_whatsapp_destino(p_token text, p_client_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  ctx jsonb;
  bid uuid;
  client public.clients%rowtype;
begin
  ctx := public.app_whatsapp_contexto(p_token);
  perform public.app_must_write(account)
  from public.app_users as account
  where account.id = (ctx->>'user_id')::uuid;
  bid := (ctx->>'business_id')::uuid;
  select * into client
  from public.clients
  where business_id = bid
    and id = btrim(coalesce(p_client_id, ''));
  if client.id is null then
    raise exception 'Cliente de outro salão';
  end if;
  return jsonb_build_object(
    'client_id', client.id,
    'name', client.name,
    'phone', client.phone
  );
end;
$$;

create or replace function public.app_whatsapp_mensagens(p_token text, p_client_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  ctx jsonb;
  bid uuid;
  client_key text := btrim(coalesce(p_client_id, ''));
begin
  ctx := public.app_whatsapp_contexto(p_token);
  bid := (ctx->>'business_id')::uuid;
  if not exists (
    select 1 from public.clients
    where business_id = bid and id = client_key
  ) then
    raise exception 'Cliente de outro salão';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', message.id,
      'direction', message.direction,
      'body', message.body,
      'status', message.status,
      'created_at', message.created_at
    ) order by message.created_at)
    from public.whatsapp_messages as message
    where message.business_id = bid
      and message.client_id = client_key
  ), '[]'::jsonb);
end;
$$;

create or replace function public.app_whatsapp_registrar(
  p_token text,
  p_client_id text,
  p_direction text,
  p_body text,
  p_status text,
  p_detail text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx jsonb;
  bid uuid;
  client_key text := btrim(coalesce(p_client_id, ''));
  direction text := btrim(coalesce(p_direction, ''));
  body text := btrim(coalesce(p_body, ''));
  status text := btrim(coalesce(p_status, ''));
  detail text := coalesce(p_detail, '');
  saved_id uuid;
  saved_at timestamptz;
begin
  ctx := public.app_whatsapp_contexto(p_token);
  perform public.app_must_write(account)
  from public.app_users as account
  where account.id = (ctx->>'user_id')::uuid;
  if not exists (
    select 1 from public.clients
    where business_id = (ctx->>'business_id')::uuid and id = client_key
  ) then
    raise exception 'Cliente de outro salão';
  end if;
  if direction not in ('out', 'in')
    or status not in ('enviada', 'erro', 'recebida')
    or char_length(body) < 1 or char_length(body) > 4000
    or char_length(detail) > 1000 then
    raise exception 'Registro de WhatsApp inválido';
  end if;
  bid := (ctx->>'business_id')::uuid;
  insert into public.whatsapp_messages (
    business_id, client_id, direction, body, status, detail, created_by
  ) values (
    bid, client_key, direction, body, status, detail, (ctx->>'user_id')::uuid
  )
  returning id, created_at into saved_id, saved_at;
  return jsonb_build_object('id', saved_id, 'created_at', saved_at);
end;
$$;

revoke all on function public.app_whatsapp_instancia(uuid) from public, anon, authenticated;
revoke all on function public.app_whatsapp_contexto(text) from public, anon, authenticated;

revoke all on function public.app_whatsapp_autorizar(text) from public, anon, authenticated;
revoke all on function public.app_whatsapp_conexao(text) from public, anon, authenticated;
revoke all on function public.app_whatsapp_definir_conexao(text, text, text) from public, anon, authenticated;
revoke all on function public.app_whatsapp_modelos(text) from public, anon, authenticated;
revoke all on function public.app_whatsapp_modelo_salvar(text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.app_whatsapp_destino(text, text) from public, anon, authenticated;
revoke all on function public.app_whatsapp_mensagens(text, text) from public, anon, authenticated;
revoke all on function public.app_whatsapp_registrar(text, text, text, text, text, text) from public, anon, authenticated;

grant execute on function public.app_whatsapp_autorizar(text) to anon, authenticated;
grant execute on function public.app_whatsapp_conexao(text) to anon, authenticated;
grant execute on function public.app_whatsapp_definir_conexao(text, text, text) to anon, authenticated;
grant execute on function public.app_whatsapp_modelos(text) to anon, authenticated;
grant execute on function public.app_whatsapp_modelo_salvar(text, uuid, text, text) to anon, authenticated;
grant execute on function public.app_whatsapp_destino(text, text) to anon, authenticated;
grant execute on function public.app_whatsapp_mensagens(text, text) to anon, authenticated;
grant execute on function public.app_whatsapp_registrar(text, text, text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
