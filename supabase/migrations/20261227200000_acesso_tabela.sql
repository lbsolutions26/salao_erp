-- Acesso do studioevo por tabela propria.
-- A senha fica só como hash bcrypt (pgcrypto). O cliente guarda um token opaco;
-- o banco guarda o SHA-256 desse token. auth.users não é apagado e o app deixa de usá-lo.
-- Tabelas de dados não ganham policy anon. Quem lê ou grava o salão chama uma função
-- security definer que confere a sessão e o salão da conta.

create extension if not exists pgcrypto;

-- No Supabase o pgcrypto fica no schema extensions. As funções que chamam
-- crypt, gen_salt, digest ou gen_random_bytes incluem esse schema no
-- search_path. Se ele não existir, o Postgres ignora o nome.

create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  password_hash text not null,
  name text not null default '',
  role text not null,
  team_role text,
  business_id uuid references public.businesses (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint app_users_role_check check (role in ('dono', 'equipe', 'operador')),
  constraint app_users_team_role_check check (team_role is null or team_role in ('partner', 'employee')),
  constraint app_users_email_unique unique (email)
);

create table if not exists public.app_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users (id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint app_sessions_token_unique unique (token_hash)
);

create index if not exists app_sessions_user_idx on public.app_sessions (user_id, created_at desc);
create index if not exists app_sessions_expires_idx on public.app_sessions (expires_at);

alter table public.app_users enable row level security;
alter table public.app_sessions enable row level security;

revoke all on table public.app_users from public, anon, authenticated;
revoke all on table public.app_sessions from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on table public.app_users from service_role';
    execute 'revoke all on table public.app_sessions from service_role';
  end if;
end $$;

-- Contas que já entram no salão passam para a tabela nova, com o mesmo id.
-- A senha aleatória abaixo não serve para login. As três contas conhecidas
-- recebem a senha definitiva fora desta migration, para o segredo não ir ao git.
insert into public.app_users (id, email, password_hash, name, role, team_role, business_id)
select
  member.user_id,
  lower(coalesce(nullif(btrim(member.email), ''), nullif(btrim(users.email), ''), member.user_id::text || '@conta.local')),
  crypt(encode(gen_random_bytes(24), 'hex'), gen_salt('bf', 10)),
  coalesce(nullif(btrim(member.name), ''), ''),
  case
    when exists (
      select 1 from public.lab_operators as operator
      where lower(operator.email) = lower(coalesce(nullif(btrim(member.email), ''), nullif(btrim(users.email), '')))
    ) then 'operador'
    when member.role = 'owner' then 'dono'
    else 'equipe'
  end,
  case member.role when 'partner' then 'partner' when 'employee' then 'employee' else null end,
  member.business_id
from public.members as member
left join auth.users as users on users.id = member.user_id
on conflict (id) do nothing;

insert into public.app_users (email, password_hash, name, role)
select
  lower(operator.email),
  crypt(encode(gen_random_bytes(24), 'hex'), gen_salt('bf', 10)),
  '',
  'operador'
from public.lab_operators as operator
where nullif(btrim(operator.email), '') is not null
  and not exists (
    select 1 from public.app_users as account
    where account.email = lower(operator.email)
  );

alter table public.members drop constraint if exists members_user_id_fkey;

alter table public.members
  add constraint members_user_fkey
  foreign key (user_id) references public.app_users (id) on delete cascade;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Cadastro pelo Supabase Auth não cria mais salão nem consome código.
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create or replace function public.app_issue_session(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  raw text := encode(gen_random_bytes(32), 'hex');
begin
  delete from public.app_sessions where expires_at <= now();
  insert into public.app_sessions (user_id, token_hash, expires_at)
  values (p_user_id, encode(digest(raw, 'sha256'), 'hex'), now() + interval '30 days');
  delete from public.app_sessions
  where user_id = p_user_id
    and id not in (
      select id from public.app_sessions
      where user_id = p_user_id
      order by created_at desc
      limit 8
    );
  return raw;
end;
$$;

create or replace function public.app_require_user(p_token text)
returns public.app_users
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  found public.app_users%rowtype;
  hash text;
begin
  if p_token is null or char_length(p_token) < 32 then
    raise exception 'Sessão inválida' using errcode = '28000';
  end if;
  hash := encode(digest(p_token, 'sha256'), 'hex');
  select account.* into found
  from public.app_sessions as session
  join public.app_users as account on account.id = session.user_id
  where session.token_hash = hash
    and session.expires_at > now();
  if found.id is null then
    raise exception 'Sessão inválida' using errcode = '28000';
  end if;
  return found;
end;
$$;

create or replace function public.app_public_user(p_user public.app_users, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'token', p_token,
    'user_id', p_user.id,
    'email', p_user.email,
    'name', p_user.name,
    'role', p_user.role,
    'team_role', p_user.team_role,
    'business_id', p_user.business_id,
    'lab', p_user.role = 'operador'
  );
$$;

create or replace function public.app_login(p_email text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  account public.app_users%rowtype;
  token text;
begin
  select * into account
  from public.app_users
  where email = lower(btrim(coalesce(p_email, '')));
  if account.id is null then
    raise exception 'E-mail ou senha incorretos.';
  end if;
  if account.password_hash is distinct from crypt(coalesce(p_password, ''), account.password_hash) then
    raise exception 'E-mail ou senha incorretos.';
  end if;
  token := public.app_issue_session(account.id);
  return public.app_public_user(account, token);
end;
$$;

create or replace function public.app_logout(p_token text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_token is null or p_token = '' then
    return;
  end if;
  delete from public.app_sessions
  where token_hash = encode(digest(p_token, 'sha256'), 'hex');
end;
$$;

create or replace function public.app_session(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
begin
  account := public.app_require_user(p_token);
  return public.app_public_user(account, p_token);
exception
  when sqlstate '28000' then
    return null;
end;
$$;

create or replace function public.app_register(
  p_email text,
  p_password text,
  p_name text,
  p_code text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  mail text := lower(btrim(coalesce(p_email, '')));
  display_name text := btrim(coalesce(p_name, ''));
  account_id uuid := gen_random_uuid();
  bid uuid;
  invite public.invites%rowtype;
  trial public.trial_invites%rowtype;
  norm text := public.normalize_trial_code(coalesce(p_code, ''));
  code_error text;
  started timestamptz := now();
  -- 30 dias no relógio de São Paulo. Com o offset fixo de -03, coincide com now() + 30 days.
  ends timestamptz := ((timezone('America/Sao_Paulo', started)) + interval '30 days') at time zone 'America/Sao_Paulo';
  token text;
  account public.app_users%rowtype;
  papel text;
  team text;
begin
  if mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Digite um e-mail válido.';
  end if;
  if char_length(coalesce(p_password, '')) < 6 then
    raise exception 'A senha precisa de pelo menos 6 caracteres.';
  end if;
  if exists (select 1 from public.app_users where email = mail) then
    raise exception 'Este e-mail já tem conta. Entre com a senha.';
  end if;
  if display_name = '' then
    display_name := split_part(mail, '@', 1);
  end if;

  select * into invite
  from public.invites
  where lower(email) = mail
    and accepted_at is null
  order by created_at desc
  limit 1
  for update;

  if invite.id is not null then
    if not public.business_is_open(invite.business_id) then
      raise exception 'Esse salão não está aceitando novos acessos.';
    end if;
    papel := 'equipe';
    team := invite.role;
    bid := invite.business_id;
    insert into public.app_users (id, email, password_hash, name, role, team_role, business_id)
    values (account_id, mail, crypt(p_password, gen_salt('bf', 10)), display_name, papel, team, bid);
    insert into public.members (user_id, business_id, role, email, name)
    values (account_id, bid, invite.role, mail, display_name);
    update public.invites set accepted_at = started where id = invite.id;
  else
    if norm = '' then
      raise exception 'O teste grátis pede um código de convite.';
    end if;
    code_error := public.check_trial_code(p_code);
    if code_error is not null then
      raise exception '%', code_error;
    end if;
    select * into trial
    from public.trial_invites
    where public.normalize_trial_code(code) = norm
    for update;
    if trial.id is null or trial.used_at is not null or trial.expires_at <= now() then
      raise exception 'Esse código de convite não existe.';
    end if;
    bid := gen_random_uuid();
    insert into public.businesses (
      id, name, status, trial_started_at, trial_ends_at, contact_whatsapp, founder, monthly_price_cents
    ) values (
      bid, 'Meu salão', 'trial', started, ends, coalesce(trial.prospect_whatsapp, ''), true, 4900
    );
    insert into public.app_users (id, email, password_hash, name, role, business_id)
    values (account_id, mail, crypt(p_password, gen_salt('bf', 10)), display_name, 'dono', bid);
    insert into public.members (user_id, business_id, role, email, name)
    values (account_id, bid, 'owner', mail, display_name);
    insert into public.salon_settings (business_id) values (bid);
    update public.trial_invites
      set used_at = started, used_by_business_id = bid
      where id = trial.id;
  end if;

  select * into account from public.app_users where id = account_id;
  token := public.app_issue_session(account.id);
  return public.app_public_user(account, token);
exception
  when unique_violation then
    raise exception 'Este e-mail já tem conta. Entre com a senha.';
end;
$$;

create or replace function public.app_must_write(p_user public.app_users)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_user.business_id is null then
    raise exception 'Sem salão nesta conta';
  end if;
  if not public.business_is_open(p_user.business_id) then
    raise exception 'O teste terminou. Dá para ver o salão, mas não para alterar.';
  end if;
  return p_user.business_id;
end;
$$;

create or replace function public.app_select(p_token text, p_table text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  result jsonb;
begin
  account := public.app_require_user(p_token);
  if account.business_id is null then
    if p_table = 'businesses' then
      return null;
    end if;
    return '[]'::jsonb;
  end if;
  if p_table = 'businesses' then
    select to_jsonb(business) into result
    from public.businesses as business
    where business.id = account.business_id;
    return result;
  end if;
  if p_table = 'invites' then
    select coalesce(jsonb_agg(to_jsonb(invite)), '[]'::jsonb) into result
    from public.invites as invite
    where invite.business_id = account.business_id
      and invite.accepted_at is null;
    return result;
  end if;
  if p_table not in (
    'salon_settings', 'staff', 'services', 'staff_prices', 'products', 'clients',
    'appointments', 'sales', 'templates', 'documents', 'outreach', 'waitlist',
    'gift_cards', 'media', 'members'
  ) then
    raise exception 'Tabela não permitida';
  end if;
  execute format(
    'select coalesce(jsonb_agg(to_jsonb(row)), ''[]''::jsonb) from public.%I as row where row.business_id = $1',
    p_table
  ) into result using account.business_id;
  return result;
end;
$$;

create or replace function public.app_update_business(p_token text, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  bid uuid;
begin
  account := public.app_require_user(p_token);
  bid := public.app_must_write(account);
  update public.businesses
  set
    name = case when p_patch ? 'name' then coalesce(p_patch->>'name', name) else name end,
    phone = case when p_patch ? 'phone' then coalesce(p_patch->>'phone', '') else phone end,
    city = case when p_patch ? 'city' then coalesce(p_patch->>'city', '') else city end,
    open_min = case when p_patch ? 'open_min' then coalesce((p_patch->>'open_min')::int, open_min) else open_min end,
    close_min = case when p_patch ? 'close_min' then coalesce((p_patch->>'close_min')::int, close_min) else close_min end,
    logo = case when p_patch ? 'logo' then coalesce(p_patch->>'logo', '') else logo end,
    demo = case when p_patch ? 'demo' then coalesce((p_patch->>'demo')::boolean, demo) else demo end,
    slug = case
      when p_patch ? 'slug' then nullif(lower(btrim(coalesce(p_patch->>'slug', ''))), '')
      else slug
    end,
    contact_whatsapp = case
      when p_patch ? 'contact_whatsapp' then coalesce(p_patch->>'contact_whatsapp', '')
      else contact_whatsapp
    end
  where id = bid;
end;
$$;

create or replace function public.app_save_settings(p_token text, p_crm jsonb, p_loyalty jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  bid uuid;
begin
  account := public.app_require_user(p_token);
  bid := public.app_must_write(account);
  insert into public.salon_settings (business_id, crm, loyalty)
  values (bid, coalesce(p_crm, '{}'::jsonb), coalesce(p_loyalty, '{}'::jsonb))
  on conflict (business_id) do update
    set crm = excluded.crm, loyalty = excluded.loyalty;
end;
$$;

create or replace function public.app_sync(p_token text, p_table text, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  bid uuid;
  rows jsonb := coalesce(p_rows, '[]'::jsonb);
begin
  account := public.app_require_user(p_token);
  bid := public.app_must_write(account);
  if jsonb_typeof(rows) <> 'array' then
    raise exception 'Envio inválido';
  end if;

  if p_table = 'staff' then
    insert into public.staff (
      business_id, id, name, role, color, email, phone, bookable, work_start, work_end, commission_percent
    )
    select
      bid, r.id, coalesce(r.name, ''), coalesce(r.role, ''), coalesce(r.color, '#6d4aff'),
      coalesce(r.email, ''), coalesce(r.phone, ''), coalesce(r.bookable, true),
      coalesce(r.work_start, '09:00'), coalesce(r.work_end, '18:00'), coalesce(r.commission_percent, 0)
    from jsonb_to_recordset(rows) as r(
      id text, name text, role text, color text, email text, phone text, bookable boolean,
      work_start text, work_end text, commission_percent numeric
    )
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      name = excluded.name, role = excluded.role, color = excluded.color, email = excluded.email,
      phone = excluded.phone, bookable = excluded.bookable, work_start = excluded.work_start,
      work_end = excluded.work_end, commission_percent = excluded.commission_percent;
    delete from public.staff
    where business_id = bid
      and id not in (
        select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
      );
  elsif p_table = 'services' then
    insert into public.services (business_id, id, name, category, minutes, price, return_days)
    select bid, r.id, coalesce(r.name, ''), coalesce(r.category, ''), coalesce(r.minutes, 60), coalesce(r.price, 0), coalesce(r.return_days, 0)
    from jsonb_to_recordset(rows) as r(id text, name text, category text, minutes int, price numeric, return_days int)
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      name = excluded.name, category = excluded.category, minutes = excluded.minutes,
      price = excluded.price, return_days = excluded.return_days;
    delete from public.services where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'products' then
    insert into public.products (business_id, id, name, price, stock)
    select bid, r.id, coalesce(r.name, ''), coalesce(r.price, 0), coalesce(r.stock, 0)
    from jsonb_to_recordset(rows) as r(id text, name text, price numeric, stock int)
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set name = excluded.name, price = excluded.price, stock = excluded.stock;
    delete from public.products where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'clients' then
    insert into public.clients (
      business_id, id, name, email, phone, notes, birthday, allergies, points, credit, created_at
    )
    select
      bid, r.id, coalesce(r.name, ''), coalesce(r.email, ''), coalesce(r.phone, ''), coalesce(r.notes, ''),
      coalesce(r.birthday, ''), coalesce(r.allergies, ''), coalesce(r.points, 0), coalesce(r.credit, 0), coalesce(r.created_at, '')
    from jsonb_to_recordset(rows) as r(
      id text, name text, email text, phone text, notes text, birthday text, allergies text,
      points int, credit numeric, created_at text
    )
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      name = excluded.name, email = excluded.email, phone = excluded.phone, notes = excluded.notes,
      birthday = excluded.birthday, allergies = excluded.allergies, points = excluded.points,
      credit = excluded.credit, created_at = excluded.created_at;
    delete from public.clients where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'appointments' then
    insert into public.appointments (
      business_id, id, client_id, client_name, staff_id, service_id, date, start, status, notes
    )
    select
      bid, r.id, nullif(r.client_id, ''), coalesce(r.client_name, ''), coalesce(r.staff_id, ''),
      coalesce(r.service_id, ''), coalesce(r.date, ''), coalesce(r.start, ''), coalesce(r.status, 'booked'), coalesce(r.notes, '')
    from jsonb_to_recordset(rows) as r(
      id text, client_id text, client_name text, staff_id text, service_id text, date text, start text, status text, notes text
    )
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      client_id = excluded.client_id, client_name = excluded.client_name, staff_id = excluded.staff_id,
      service_id = excluded.service_id, date = excluded.date, start = excluded.start,
      status = excluded.status, notes = excluded.notes;
    delete from public.appointments where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'sales' then
    insert into public.sales (
      business_id, id, appointment_id, client_id, client_name, staff_id, items, tip, discount, method,
      total, points_used, points_earned, credit_used, gift_card_id, gift_used, commission,
      refunded_at, refund_reason, created_at
    )
    select
      bid, r.id, nullif(r.appointment_id, ''), nullif(r.client_id, ''), coalesce(r.client_name, ''),
      coalesce(r.staff_id, ''), coalesce(r.items, '[]'::jsonb), coalesce(r.tip, 0), coalesce(r.discount, 0),
      coalesce(r.method, 'pix'), coalesce(r.total, 0), coalesce(r.points_used, 0), coalesce(r.points_earned, 0),
      coalesce(r.credit_used, 0), nullif(r.gift_card_id, ''), coalesce(r.gift_used, 0), coalesce(r.commission, 0),
      coalesce(r.refunded_at, ''), coalesce(r.refund_reason, ''), coalesce(r.created_at, '')
    from jsonb_to_recordset(rows) as r(
      id text, appointment_id text, client_id text, client_name text, staff_id text, items jsonb,
      tip numeric, discount numeric, method text, total numeric, points_used int, points_earned int,
      credit_used numeric, gift_card_id text, gift_used numeric, commission numeric,
      refunded_at text, refund_reason text, created_at text
    )
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      appointment_id = excluded.appointment_id, client_id = excluded.client_id, client_name = excluded.client_name,
      staff_id = excluded.staff_id, items = excluded.items, tip = excluded.tip, discount = excluded.discount,
      method = excluded.method, total = excluded.total, points_used = excluded.points_used,
      points_earned = excluded.points_earned, credit_used = excluded.credit_used, gift_card_id = excluded.gift_card_id,
      gift_used = excluded.gift_used, commission = excluded.commission, refunded_at = excluded.refunded_at,
      refund_reason = excluded.refund_reason, created_at = excluded.created_at;
    delete from public.sales where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'templates' then
    insert into public.templates (business_id, id, name, body, fields)
    select bid, r.id, coalesce(r.name, ''), coalesce(r.body, ''), coalesce(r.fields, '[]'::jsonb)
    from jsonb_to_recordset(rows) as r(id text, name text, body text, fields jsonb)
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set name = excluded.name, body = excluded.body, fields = excluded.fields;
    delete from public.templates where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'documents' then
    insert into public.documents (
      business_id, id, template_id, template_name, body, client_id, client_name, appointment_id, answers, signature, created_at, signed_at
    )
    select
      bid, r.id, coalesce(r.template_id, ''), coalesce(r.template_name, ''), coalesce(r.body, ''),
      nullif(r.client_id, ''), coalesce(r.client_name, ''), nullif(r.appointment_id, ''),
      coalesce(r.answers, '[]'::jsonb), coalesce(r.signature, ''), coalesce(r.created_at, ''), coalesce(r.signed_at, '')
    from jsonb_to_recordset(rows) as r(
      id text, template_id text, template_name text, body text, client_id text, client_name text,
      appointment_id text, answers jsonb, signature text, created_at text, signed_at text
    )
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      template_id = excluded.template_id, template_name = excluded.template_name, body = excluded.body,
      client_id = excluded.client_id, client_name = excluded.client_name, appointment_id = excluded.appointment_id,
      answers = excluded.answers, signature = excluded.signature, created_at = excluded.created_at, signed_at = excluded.signed_at;
    delete from public.documents where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'outreach' then
    insert into public.outreach (business_id, id, client_id, kind, ref, at)
    select bid, r.id, coalesce(r.client_id, ''), coalesce(r.kind, ''), coalesce(r.ref, ''), coalesce(r.at, '')
    from jsonb_to_recordset(rows) as r(id text, client_id text, kind text, ref text, at text)
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      client_id = excluded.client_id, kind = excluded.kind, ref = excluded.ref, at = excluded.at;
    delete from public.outreach where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'waitlist' then
    insert into public.waitlist (
      business_id, id, client_id, client_name, phone, service_id, staff_id, date, note, created_at
    )
    select
      bid, r.id, nullif(r.client_id, ''), coalesce(r.client_name, ''), coalesce(r.phone, ''),
      coalesce(r.service_id, ''), coalesce(r.staff_id, ''), coalesce(r.date, ''), coalesce(r.note, ''), coalesce(r.created_at, '')
    from jsonb_to_recordset(rows) as r(
      id text, client_id text, client_name text, phone text, service_id text, staff_id text, date text, note text, created_at text
    )
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      client_id = excluded.client_id, client_name = excluded.client_name, phone = excluded.phone,
      service_id = excluded.service_id, staff_id = excluded.staff_id, date = excluded.date,
      note = excluded.note, created_at = excluded.created_at;
    delete from public.waitlist where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'gift_cards' then
    insert into public.gift_cards (business_id, id, code, initial, balance, client_id, created_at)
    select bid, r.id, coalesce(r.code, ''), coalesce(r.initial, 0), coalesce(r.balance, 0), nullif(r.client_id, ''), coalesce(r.created_at, '')
    from jsonb_to_recordset(rows) as r(id text, code text, initial numeric, balance numeric, client_id text, created_at text)
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      code = excluded.code, initial = excluded.initial, balance = excluded.balance,
      client_id = excluded.client_id, created_at = excluded.created_at;
    delete from public.gift_cards where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  elsif p_table = 'media' then
    insert into public.media (business_id, id, owner_kind, owner_id, kind, name, mime, created_at)
    select
      bid, r.id, coalesce(r.owner_kind, ''), coalesce(r.owner_id, ''), coalesce(r.kind, ''),
      coalesce(r.name, ''), coalesce(r.mime, ''), coalesce(r.created_at, '')
    from jsonb_to_recordset(rows) as r(
      id text, owner_kind text, owner_id text, kind text, name text, mime text, created_at text
    )
    where r.id is not null and r.id <> ''
    on conflict (business_id, id) do update set
      owner_kind = excluded.owner_kind, owner_id = excluded.owner_id, kind = excluded.kind,
      name = excluded.name, mime = excluded.mime, created_at = excluded.created_at;
    delete from public.media where business_id = bid and id not in (
      select r.id from jsonb_to_recordset(rows) as r(id text) where r.id is not null and r.id <> ''
    );
  else
    raise exception 'Tabela não permitida';
  end if;
end;
$$;

create or replace function public.app_sync_prices(p_token text, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  bid uuid;
  rows jsonb := coalesce(p_rows, '[]'::jsonb);
begin
  account := public.app_require_user(p_token);
  bid := public.app_must_write(account);
  insert into public.staff_prices (business_id, staff_id, service_id, price)
  select bid, r.staff_id, r.service_id, coalesce(r.price, 0)
  from jsonb_to_recordset(rows) as r(staff_id text, service_id text, price numeric)
  where r.staff_id is not null and r.staff_id <> '' and r.service_id is not null and r.service_id <> ''
  on conflict (business_id, staff_id, service_id) do update set price = excluded.price;
  delete from public.staff_prices as price
  where price.business_id = bid
    and not exists (
      select 1
      from jsonb_to_recordset(rows) as r(staff_id text, service_id text)
      where r.staff_id = price.staff_id and r.service_id = price.service_id
    );
end;
$$;

create or replace function public.app_member_role(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.members where user_id = p_user_id limit 1;
$$;

create or replace function public.app_create_invite(p_token text, p_email text, p_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  bid uuid;
  mail text := lower(btrim(coalesce(p_email, '')));
  new_id text := gen_random_uuid()::text;
begin
  account := public.app_require_user(p_token);
  bid := public.app_must_write(account);
  if public.app_member_role(account.id) not in ('owner', 'partner') then
    raise exception 'Sem permissão para convidar';
  end if;
  if p_role not in ('partner', 'employee') then
    raise exception 'Escolha sócio ou empregado';
  end if;
  if mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Digite um e-mail válido';
  end if;
  if mail = account.email then
    raise exception 'Você já entra neste salão';
  end if;
  if exists (
    select 1 from public.members
    where business_id = bid and lower(email) = mail and email <> ''
  ) or exists (
    select 1 from public.app_users
    where business_id = bid and email = mail
  ) then
    raise exception 'Essa pessoa já entra neste salão';
  end if;
  delete from public.invites
  where business_id = bid and lower(email) = mail and accepted_at is null;
  insert into public.invites (id, business_id, email, role)
  values (new_id, bid, mail, p_role);
  return new_id;
end;
$$;

create or replace function public.app_revoke_invite(p_token text, p_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  bid uuid;
begin
  account := public.app_require_user(p_token);
  bid := public.app_must_write(account);
  if public.app_member_role(account.id) not in ('owner', 'partner') then
    raise exception 'Sem permissão para cancelar o convite';
  end if;
  delete from public.invites
  where id = p_id and business_id = bid and accepted_at is null;
end;
$$;

create or replace function public.app_remove_member(p_token text, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  bid uuid;
  target_role text;
  target_business uuid;
begin
  account := public.app_require_user(p_token);
  bid := public.app_must_write(account);
  if public.app_member_role(account.id) <> 'owner' then
    raise exception 'Só o dono remove acessos';
  end if;
  if p_user_id = account.id then
    raise exception 'Você não pode remover o próprio acesso';
  end if;
  select role, business_id into target_role, target_business
  from public.members where user_id = p_user_id;
  if target_business is null or target_business <> bid then
    raise exception 'Pessoa não encontrada neste salão';
  end if;
  if target_role = 'owner' then
    raise exception 'O dono não pode ser removido';
  end if;
  delete from public.app_users where id = p_user_id;
end;
$$;

create or replace function public.app_accept_invite(p_token text, p_id text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  inv public.invites%rowtype;
  old_bid uuid;
begin
  account := public.app_require_user(p_token);
  select * into inv from public.invites where id = p_id and accepted_at is null;
  if inv.id is null then
    raise exception 'Convite não encontrado';
  end if;
  if lower(inv.email) <> account.email then
    raise exception 'Este convite é de outro e-mail';
  end if;
  if not public.business_is_open(inv.business_id) then
    raise exception 'Esse salão não está aceitando novos acessos.';
  end if;
  select business_id into old_bid from public.members where user_id = account.id;
  perform set_config('frexa.member_write', '1', true);
  if old_bid is null then
    insert into public.members (user_id, business_id, role, email, name)
    values (account.id, inv.business_id, inv.role, account.email, account.name);
  else
    update public.members
      set business_id = inv.business_id, role = inv.role, email = account.email
      where user_id = account.id;
  end if;
  update public.app_users
    set business_id = inv.business_id, role = 'equipe', team_role = inv.role
    where id = account.id;
  perform set_config('frexa.member_write', '', true);
  update public.invites set accepted_at = now() where id = p_id;
  if old_bid is not null and old_bid <> inv.business_id then
    if not exists (select 1 from public.members where business_id = old_bid)
       and not exists (select 1 from public.clients where business_id = old_bid)
       and not exists (select 1 from public.appointments where business_id = old_bid)
       and not exists (select 1 from public.sales where business_id = old_bid)
       and not exists (select 1 from public.products where business_id = old_bid)
       and not exists (select 1 from public.documents where business_id = old_bid)
       and not exists (select 1 from public.gift_cards where business_id = old_bid)
       and not exists (select 1 from public.waitlist where business_id = old_bid)
       and (select count(*) from public.staff where business_id = old_bid) <= 1
       and exists (
         select 1 from public.businesses
         where id = old_bid and btrim(name) in ('Meu salão', 'Seu salão', '')
       ) then
      delete from public.businesses where id = old_bid;
    end if;
  end if;
  return inv.business_id;
end;
$$;

create or replace function public.app_pending_invites(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  result jsonb;
begin
  account := public.app_require_user(p_token);
  select coalesce(jsonb_agg(to_jsonb(row)), '[]'::jsonb) into result
  from (
    select invites.id, businesses.name as business_name, invites.email, invites.role, invites.created_at
    from public.invites as invites
    join public.businesses as businesses on businesses.id = invites.business_id
    where invites.accepted_at is null
      and lower(invites.email) = account.email
    order by invites.created_at desc
  ) as row;
  return result;
end;
$$;

create or replace function public.app_rename(p_token text, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  next_name text := btrim(coalesce(p_name, ''));
begin
  account := public.app_require_user(p_token);
  if next_name = '' then
    raise exception 'Digite o nome';
  end if;
  update public.app_users set name = next_name where id = account.id;
  update public.members set name = next_name where user_id = account.id;
end;
$$;

create or replace function public.app_change_password(p_token text, p_current text, p_next text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  account public.app_users%rowtype;
begin
  account := public.app_require_user(p_token);
  if account.password_hash is distinct from crypt(coalesce(p_current, ''), account.password_hash) then
    raise exception 'A senha atual não confere.';
  end if;
  if char_length(coalesce(p_next, '')) < 6 then
    raise exception 'A senha precisa de pelo menos 6 caracteres.';
  end if;
  update public.app_users
    set password_hash = crypt(p_next, gen_salt('bf', 10))
    where id = account.id;
end;
$$;

create or replace function public.app_is_operator(p_token text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
begin
  account := public.app_require_user(p_token);
  return account.role = 'operador';
exception
  when sqlstate '28000' then
    return false;
end;
$$;

create or replace function public.app_whatsapp(p_token text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
begin
  account := public.app_require_user(p_token);
  return coalesce((select whatsapp from public.lab_settings where id = 1), '');
exception
  when sqlstate '28000' then
    return '';
end;
$$;

create or replace function public.app_lab_roster(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  result jsonb;
begin
  account := public.app_require_user(p_token);
  if account.role <> 'operador' then
    raise exception 'Sem permissão da Evolua Lab';
  end if;
  select coalesce(jsonb_agg(to_jsonb(row)), '[]'::jsonb) into result
  from public.lab_trial_roster(account.email) as row;
  return result;
end;
$$;

create or replace function public.app_lab_open_invites(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  result jsonb;
begin
  account := public.app_require_user(p_token);
  if account.role <> 'operador' then
    raise exception 'Sem permissão da Evolua Lab';
  end if;
  select coalesce(jsonb_agg(to_jsonb(row)), '[]'::jsonb) into result
  from public.lab_open_invites(account.email) as row;
  return result;
end;
$$;

create or replace function public.app_lab_create_invite(
  p_token text,
  p_prospect_name text,
  p_prospect_whatsapp text,
  p_days int
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
begin
  account := public.app_require_user(p_token);
  if account.role <> 'operador' then
    raise exception 'Sem permissão da Evolua Lab';
  end if;
  return public.lab_create_trial_invite(p_prospect_name, p_prospect_whatsapp, p_days, account.email);
end;
$$;

create or replace function public.app_lab_activate(
  p_token text,
  p_business_id uuid,
  p_paid_until timestamptz,
  p_plan_label text,
  p_monthly_price_cents integer,
  p_founder boolean
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
begin
  account := public.app_require_user(p_token);
  if account.role <> 'operador' then
    raise exception 'Sem permissão da Evolua Lab';
  end if;
  perform public.lab_activate_salon(
    p_business_id,
    p_paid_until,
    p_plan_label,
    account.email,
    p_monthly_price_cents,
    p_founder
  );
end;
$$;

-- Arquivo no bucket não passa por RPC. A policy abaixo só libera o caminho do salão
-- da sessão enviada no cabeçalho, e só grava se o salão ainda pode escrever.
create or replace function public.app_storage_ok(p_name text, p_write boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  headers json;
  tok text;
  account public.app_users%rowtype;
  bid uuid;
begin
  headers := nullif(current_setting('request.headers', true), '')::json;
  if headers is null then
    return false;
  end if;
  tok := coalesce(headers->>'x-app-session', '');
  if tok = '' then
    return false;
  end if;
  account := public.app_require_user(tok);
  bid := account.business_id;
  if bid is null then
    return false;
  end if;
  if split_part(coalesce(p_name, ''), '/', 1) is distinct from bid::text then
    return false;
  end if;
  if p_write and not public.business_is_open(bid) then
    return false;
  end if;
  return true;
exception
  when others then
    return false;
end;
$$;

drop policy if exists media_session_select on storage.objects;
drop policy if exists media_session_insert on storage.objects;
drop policy if exists media_session_update on storage.objects;
drop policy if exists media_session_delete on storage.objects;

create policy media_session_select on storage.objects
  for select to anon
  using (bucket_id = 'salon-media' and public.app_storage_ok(name, false));

create policy media_session_insert on storage.objects
  for insert to anon
  with check (bucket_id = 'salon-media' and public.app_storage_ok(name, true));

create policy media_session_update on storage.objects
  for update to anon
  using (bucket_id = 'salon-media' and public.app_storage_ok(name, true))
  with check (bucket_id = 'salon-media' and public.app_storage_ok(name, true));

create policy media_session_delete on storage.objects
  for delete to anon
  using (bucket_id = 'salon-media' and public.app_storage_ok(name, true));

grant select, insert, update, delete on storage.objects to anon;

revoke all on function public.app_issue_session(uuid) from public, anon, authenticated;
revoke all on function public.app_require_user(text) from public, anon, authenticated;
revoke all on function public.app_public_user(public.app_users, text) from public, anon, authenticated;
revoke all on function public.app_must_write(public.app_users) from public, anon, authenticated;
revoke all on function public.app_member_role(uuid) from public, anon, authenticated;

revoke all on function public.app_login(text, text) from public;
revoke all on function public.app_logout(text) from public;
revoke all on function public.app_session(text) from public;
revoke all on function public.app_register(text, text, text, text) from public;
revoke all on function public.app_select(text, text) from public;
revoke all on function public.app_update_business(text, jsonb) from public;
revoke all on function public.app_save_settings(text, jsonb, jsonb) from public;
revoke all on function public.app_sync(text, text, jsonb) from public;
revoke all on function public.app_sync_prices(text, jsonb) from public;
revoke all on function public.app_create_invite(text, text, text) from public;
revoke all on function public.app_revoke_invite(text, text) from public;
revoke all on function public.app_remove_member(text, uuid) from public;
revoke all on function public.app_accept_invite(text, text) from public;
revoke all on function public.app_pending_invites(text) from public;
revoke all on function public.app_rename(text, text) from public;
revoke all on function public.app_change_password(text, text, text) from public;
revoke all on function public.app_is_operator(text) from public;
revoke all on function public.app_whatsapp(text) from public;
revoke all on function public.app_lab_roster(text) from public;
revoke all on function public.app_lab_open_invites(text) from public;
revoke all on function public.app_lab_create_invite(text, text, text, int) from public;
revoke all on function public.app_lab_activate(text, uuid, timestamptz, text, integer, boolean) from public;
revoke all on function public.app_storage_ok(text, boolean) from public;

grant execute on function public.app_login(text, text) to anon, authenticated;
grant execute on function public.app_logout(text) to anon, authenticated;
grant execute on function public.app_session(text) to anon, authenticated;
grant execute on function public.app_register(text, text, text, text) to anon, authenticated;
grant execute on function public.app_select(text, text) to anon, authenticated;
grant execute on function public.app_update_business(text, jsonb) to anon, authenticated;
grant execute on function public.app_save_settings(text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.app_sync(text, text, jsonb) to anon, authenticated;
grant execute on function public.app_sync_prices(text, jsonb) to anon, authenticated;
grant execute on function public.app_create_invite(text, text, text) to anon, authenticated;
grant execute on function public.app_revoke_invite(text, text) to anon, authenticated;
grant execute on function public.app_remove_member(text, uuid) to anon, authenticated;
grant execute on function public.app_accept_invite(text, text) to anon, authenticated;
grant execute on function public.app_pending_invites(text) to anon, authenticated;
grant execute on function public.app_rename(text, text) to anon, authenticated;
grant execute on function public.app_change_password(text, text, text) to anon, authenticated;
grant execute on function public.app_is_operator(text) to anon, authenticated;
grant execute on function public.app_whatsapp(text) to anon, authenticated;
grant execute on function public.app_lab_roster(text) to anon, authenticated;
grant execute on function public.app_lab_open_invites(text) to anon, authenticated;
grant execute on function public.app_lab_create_invite(text, text, text, int) to anon, authenticated;
grant execute on function public.app_lab_activate(text, uuid, timestamptz, text, integer, boolean) to anon, authenticated;
grant execute on function public.app_storage_ok(text, boolean) to anon, authenticated;

notify pgrst, 'reload schema';
