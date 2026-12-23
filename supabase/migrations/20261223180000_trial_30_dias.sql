-- Teste grátis de 30 dias do studioevo. (piloto fechado).
-- NÃO aplicar no Supabase de produção nesta entrega.
-- Quem aplica, a ordem e como reverter: supabase/PILOTO-TRIAL.md
--
-- Salões que já existem recebem status active e um slug.
-- Trial novo só nasce com código válido. Convite de equipe tem prioridade.
-- Escrita exige acesso vigente. Leitura do próprio salão continua após o fim.
-- O público lê só o salão do slug, e só enquanto o acesso está vigente.

alter table public.businesses
  add column if not exists status text not null default 'active',
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists paid_until timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists slug text,
  add column if not exists contact_whatsapp text not null default '',
  add column if not exists monthly_price_cents integer,
  add column if not exists founder boolean not null default false;

alter table public.businesses drop constraint if exists businesses_status_check;
alter table public.businesses
  add constraint businesses_status_check
  check (status in ('trial', 'active', 'expired', 'cancelled'));

alter table public.businesses drop constraint if exists businesses_monthly_price_check;
alter table public.businesses
  add constraint businesses_monthly_price_check
  check (monthly_price_cents is null or monthly_price_cents > 0);

-- Cliente fundador paga 4900 centavos (R$ 49) enquanto for cliente.
alter table public.businesses drop constraint if exists businesses_founder_price_check;
alter table public.businesses
  add constraint businesses_founder_price_check
  check (founder = false or monthly_price_cents = 4900);

update public.businesses
set status = 'active'
where trial_started_at is null
  and status is distinct from 'trial';

create unique index if not exists businesses_slug_key on public.businesses (slug);
create index if not exists businesses_status_idx on public.businesses (status);
create index if not exists members_business_id_idx on public.members (business_id);

do $$
declare
  row record;
  base text;
  candidate text;
  n int;
begin
  for row in
    select id, name
    from public.businesses
    where slug is null
    order by created_at, id
  loop
    base := trim(both '-' from regexp_replace(
      translate(
        lower(coalesce(row.name, '')),
        'áàâãäåéèêëíìîïóòôõöúùûüçñýÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ',
        'aaaaaaeeeeiiiiooooouuuucnyAAAAAAEEEEIIIIOOOOOUUUUCNY'
      ),
      '[^a-z0-9]+',
      '-',
      'g'
    ));
    base := left(base, 40);
    if base is null or char_length(base) < 3 then
      base := 'salao-' || left(replace(row.id::text, '-', ''), 8);
    end if;
    candidate := base;
    n := 2;
    while exists (select 1 from public.businesses where slug = candidate) loop
      candidate := left(base, 42) || '-' || n::text;
      n := n + 1;
      if n > 50 then
        candidate := 'salao-' || left(replace(row.id::text, '-', ''), 12);
        exit;
      end if;
    end loop;
    update public.businesses set slug = candidate where id = row.id;
  end loop;
end $$;

alter table public.businesses drop constraint if exists businesses_slug_format;
alter table public.businesses
  add constraint businesses_slug_format
  check (
    slug is null
    or (
      char_length(slug) between 3 and 48
      and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
    )
  );

create table if not exists public.trial_invites (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  prospect_name text not null default '',
  prospect_whatsapp text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by_business_id uuid references public.businesses (id) on delete set null,
  created_by text not null default ''
);

create table if not exists public.trial_activations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  activated_by text not null,
  activated_at timestamptz not null default now(),
  paid_until timestamptz not null,
  plan_label text not null default '',
  monthly_price_cents integer,
  founder boolean not null default false,
  previous_status text not null default '',
  previous_paid_until timestamptz,
  previous_monthly_price_cents integer,
  previous_founder boolean not null default false
);

alter table public.trial_activations
  add column if not exists monthly_price_cents integer,
  add column if not exists founder boolean not null default false,
  add column if not exists previous_monthly_price_cents integer,
  add column if not exists previous_founder boolean not null default false;

alter table public.trial_activations drop constraint if exists trial_activations_price_check;
alter table public.trial_activations
  add constraint trial_activations_price_check
  check (monthly_price_cents is null or monthly_price_cents > 0);

alter table public.trial_activations drop constraint if exists trial_activations_founder_price_check;
alter table public.trial_activations
  add constraint trial_activations_founder_price_check
  check (founder = false or monthly_price_cents = 4900);

create table if not exists public.lab_operators (
  email text primary key,
  created_at timestamptz not null default now()
);

create table if not exists public.lab_settings (
  id int primary key default 1 check (id = 1),
  whatsapp text not null default ''
);

insert into public.lab_settings (id, whatsapp)
values (1, '')
on conflict (id) do nothing;

alter table public.trial_invites enable row level security;
alter table public.trial_activations enable row level security;
alter table public.lab_operators enable row level security;
alter table public.lab_settings enable row level security;

revoke all on table public.trial_invites from public, anon, authenticated;
revoke all on table public.trial_activations from public, anon, authenticated;
revoke all on table public.lab_operators from public, anon, authenticated;
revoke all on table public.lab_settings from public, anon, authenticated;

create index if not exists trial_invites_used_business_idx
  on public.trial_invites (used_by_business_id);
create index if not exists trial_activations_business_idx
  on public.trial_activations (business_id, activated_at desc);

create or replace function public.normalize_trial_code(p_code text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(trim(coalesce(p_code, '')), '[^A-Za-z0-9]', '', 'g'));
$$;

create unique index if not exists trial_invites_code_norm
  on public.trial_invites (public.normalize_trial_code(code));

create or replace function public.my_business_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select business_id from public.members where user_id = (select auth.uid());
$$;

create or replace function public.business_is_open(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.businesses as business
    where business.id = bid
      and (
        (
          business.status = 'trial'
          and business.trial_ends_at is not null
          and now() < business.trial_ends_at
        )
        or (
          business.status = 'active'
          and (business.paid_until is null or now() < business.paid_until)
        )
      )
  );
$$;

create or replace function public.business_can_write(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.business_is_open(bid)
    and bid in (select public.my_business_ids());
$$;

create or replace function public.safe_uuid(value text)
returns uuid
language plpgsql
immutable
as $$
begin
  if value is null or value = '' then
    return null;
  end if;
  return value::uuid;
exception
  when invalid_text_representation then
    return null;
end;
$$;

revoke all on function public.normalize_trial_code(text) from public, anon, authenticated;
revoke all on function public.business_is_open(uuid) from public, anon, authenticated;
revoke all on function public.business_can_write(uuid) from public, anon, authenticated;
revoke all on function public.safe_uuid(text) from public, anon, authenticated;
grant execute on function public.business_can_write(uuid) to authenticated;
grant execute on function public.safe_uuid(text) to authenticated;

create or replace function public.guard_business_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.slug is not null and (
    char_length(new.slug) < 3
    or char_length(new.slug) > 48
    or new.slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  ) then
    raise exception 'Use um endereço com letras minúsculas, números e hífen.';
  end if;
  if coalesce(current_setting('frexa.lab_write', true), '') = '1' then
    return new;
  end if;
  if new.status is distinct from old.status
     or new.trial_started_at is distinct from old.trial_started_at
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.paid_until is distinct from old.paid_until
     or new.monthly_price_cents is distinct from old.monthly_price_cents
     or new.founder is distinct from old.founder
     or new.created_at is distinct from old.created_at
  then
    raise exception 'Não altere o plano por aqui';
  end if;
  if new.id is distinct from old.id then
    raise exception 'Não altere o salão por aqui';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_business_update on public.businesses;
create trigger guard_business_update
  before update on public.businesses
  for each row
  execute function public.guard_business_update();

revoke all on function public.guard_business_update() from public, anon, authenticated;

create or replace function public.guard_staff_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_status text;
  total int;
begin
  if tg_op <> 'INSERT' then
    return new;
  end if;
  select status into current_status from public.businesses where id = new.business_id;
  if current_status is distinct from 'trial' then
    return new;
  end if;
  select count(*) into total from public.staff where business_id = new.business_id;
  if total >= 10 then
    raise exception 'O teste grátis permite até 10 profissionais.';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_staff_cap on public.staff;
create trigger guard_staff_cap
  before insert on public.staff
  for each row
  execute function public.guard_staff_cap();

revoke all on function public.guard_staff_cap() from public, anon, authenticated;

create or replace function public.trial_make_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw text := '';
  i int;
  alphabet_length int := char_length(alphabet);
begin
  for i in 1..8 loop
    raw := raw || substr(alphabet, 1 + floor(random() * alphabet_length)::int, 1);
  end loop;
  return substr(raw, 1, 4) || '-' || substr(raw, 5, 4);
end;
$$;

revoke all on function public.trial_make_code() from public, anon, authenticated;

create or replace function public.is_lab_operator()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.lab_operators
    where public.user_email() <> ''
      and lower(email) = public.user_email()
  );
$$;

revoke all on function public.is_lab_operator() from public, anon;
grant execute on function public.is_lab_operator() to authenticated;

create or replace function public.lab_actor(p_actor text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  mail text := public.user_email();
begin
  if mail <> '' then
    if not public.is_lab_operator() then
      raise exception 'Sem permissão da Evolua Lab';
    end if;
    return mail;
  end if;
  if nullif(btrim(coalesce(p_actor, '')), '') is null then
    raise exception 'Informe quem está fazendo esta ação';
  end if;
  return btrim(p_actor);
end;
$$;

revoke all on function public.lab_actor(text) from public, anon, authenticated;

create or replace function public.check_trial_code(p_code text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  inv public.trial_invites%rowtype;
  norm text := public.normalize_trial_code(p_code);
begin
  if norm = '' then
    return 'O teste grátis pede um código de convite.';
  end if;
  select * into inv
  from public.trial_invites
  where public.normalize_trial_code(code) = norm;
  if inv.id is null then
    return 'Esse código de convite não existe.';
  end if;
  if inv.used_at is not null then
    return 'Esse código de convite já foi usado.';
  end if;
  if inv.expires_at <= now() then
    return 'Esse código de convite venceu.';
  end if;
  return null;
end;
$$;

revoke all on function public.check_trial_code(text) from public;
grant execute on function public.check_trial_code(text) to anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid;
  invite_role text;
  invite_id text;
  display_name text := coalesce(new.raw_user_meta_data->>'name', '');
  -- O código é só a senha de uso único. Ele é conferido na tabela trial_invites.
  -- Não é um papel de autorização gravado pelo usuário.
  norm text := public.normalize_trial_code(coalesce(new.raw_user_meta_data->>'trial_code', ''));
  trial public.trial_invites%rowtype;
  started timestamptz := now();
begin
  select invites.business_id, invites.role, invites.id
    into bid, invite_role, invite_id
  from public.invites as invites
  where lower(invites.email) = lower(coalesce(new.email, ''))
    and invites.accepted_at is null
  order by invites.created_at desc
  limit 1;

  if bid is not null then
    insert into public.members (user_id, business_id, role, email, name)
    values (new.id, bid, invite_role, lower(coalesce(new.email, '')), display_name);
    update public.invites set accepted_at = now() where id = invite_id;
    return new;
  end if;

  if norm = '' then
    return new;
  end if;

  select * into trial
  from public.trial_invites
  where public.normalize_trial_code(code) = norm
  for update;

  if trial.id is null or trial.used_at is not null or trial.expires_at <= now() then
    return new;
  end if;

  bid := gen_random_uuid();
  insert into public.businesses (id, name, status, trial_started_at, trial_ends_at, contact_whatsapp)
  values (bid, 'Meu salão', 'trial', started, started + interval '30 days', coalesce(trial.prospect_whatsapp, ''));
  insert into public.members (user_id, business_id, role, email, name)
  values (new.id, bid, 'owner', lower(coalesce(new.email, '')), display_name);
  insert into public.salon_settings (business_id) values (bid);
  update public.trial_invites
    set used_at = started, used_by_business_id = bid
    where id = trial.id;
  return new;
end;
$$;

create or replace function public.lab_create_trial_invite(
  p_prospect_name text,
  p_prospect_whatsapp text,
  p_days int default 14,
  p_actor text default ''
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  actor text := public.lab_actor(p_actor);
  new_code text;
  attempts int := 0;
  days int := greatest(1, least(coalesce(p_days, 14), 60));
begin
  if char_length(btrim(coalesce(p_prospect_name, ''))) < 2 then
    raise exception 'Informe o nome do cliente';
  end if;
  loop
    attempts := attempts + 1;
    if attempts > 8 then
      raise exception 'Não consegui gerar um código. Tente de novo.';
    end if;
    new_code := public.trial_make_code();
    exit when not exists (
      select 1 from public.trial_invites
      where public.normalize_trial_code(code) = public.normalize_trial_code(new_code)
    );
  end loop;
  insert into public.trial_invites (code, prospect_name, prospect_whatsapp, expires_at, created_by)
  values (new_code, btrim(p_prospect_name), btrim(coalesce(p_prospect_whatsapp, '')), now() + make_interval(days => days), actor);
  return new_code;
end;
$$;

drop function if exists public.lab_activate_salon(uuid, timestamptz, text, text);

create or replace function public.lab_activate_salon(
  p_business_id uuid,
  p_paid_until timestamptz,
  p_plan_label text default '',
  p_actor text default '',
  p_monthly_price_cents integer default null,
  p_founder boolean default false
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor text := public.lab_actor(p_actor);
  biz public.businesses%rowtype;
  founder_flag boolean := coalesce(p_founder, false);
  label text := btrim(coalesce(p_plan_label, ''));
  price integer := p_monthly_price_cents;
begin
  if p_paid_until is null or p_paid_until <= now() then
    raise exception 'Informe uma data futura para o plano pago';
  end if;
  if label = 'Fundador R$ 49' then
    founder_flag := true;
  end if;
  if founder_flag then
    -- Os 5 do primeiro lote, e qualquer outro marcado fundador, ficam em 4900.
    price := 4900;
    label := 'Fundador R$ 49';
  elsif price is null then
    price := case label
      when 'Mensal R$ 59' then 5900
      when 'Mensal R$ 99' then 9900
      when 'Mensal R$ 149' then 14900
      else null
    end;
  end if;
  if price is null or price <= 0 then
    raise exception 'Informe o preço mensal combinado';
  end if;
  if price = 4900 and not founder_flag then
    raise exception 'R$ 49 é o preço de cliente fundador';
  end if;
  select * into biz from public.businesses where id = p_business_id for update;
  if biz.id is null then
    raise exception 'Salão não encontrado';
  end if;
  insert into public.trial_activations (
    business_id, activated_by, paid_until, plan_label, monthly_price_cents, founder,
    previous_status, previous_paid_until, previous_monthly_price_cents, previous_founder
  ) values (
    biz.id, actor, p_paid_until, label, price, founder_flag,
    biz.status, biz.paid_until, biz.monthly_price_cents, biz.founder
  );
  perform set_config('frexa.lab_write', '1', true);
  update public.businesses
    set status = 'active',
        paid_until = p_paid_until,
        monthly_price_cents = price,
        founder = founder_flag
    where id = biz.id;
  perform set_config('frexa.lab_write', '', true);
end;
$$;

drop function if exists public.lab_trial_roster(text);

create or replace function public.lab_trial_roster(p_actor text default '')
returns table (
  business_id uuid,
  salon_name text,
  slug text,
  contact_whatsapp text,
  status text,
  owner_name text,
  owner_email text,
  trial_code text,
  prospect_name text,
  prospect_whatsapp text,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  trial_day int,
  paid_until timestamptz,
  converted boolean,
  staff_count int,
  client_count int,
  appointment_count int,
  sale_count int,
  notice text,
  last_activated_by text,
  last_activated_at timestamptz,
  monthly_price_cents integer,
  founder boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.lab_actor(p_actor);
  return query
  select
    business.id,
    business.name,
    business.slug,
    business.contact_whatsapp,
    case
      when business.status = 'cancelled' then 'cancelled'
      when business.status = 'trial' and (business.trial_ends_at is null or now() >= business.trial_ends_at) then 'expired'
      when business.status = 'active' and business.paid_until is not null and now() >= business.paid_until then 'expired'
      when business.status = 'expired' then 'expired'
      else business.status
    end as status,
    coalesce(owner.name, ''),
    coalesce(owner.email, ''),
    coalesce(invite.code, ''),
    coalesce(invite.prospect_name, ''),
    coalesce(invite.prospect_whatsapp, ''),
    business.trial_started_at,
    business.trial_ends_at,
    case
      when business.trial_started_at is null then null
      else (
        (timezone('America/Sao_Paulo', now()))::date
        - (timezone('America/Sao_Paulo', business.trial_started_at))::date
        + 1
      )::int
    end as trial_day,
    business.paid_until,
    (business.status = 'active' and business.paid_until is not null) as converted,
    (select count(*)::int from public.staff as person where person.business_id = business.id),
    (select count(*)::int from public.clients as client where client.business_id = business.id),
    (select count(*)::int from public.appointments as appointment where appointment.business_id = business.id),
    (select count(*)::int from public.sales as sale where sale.business_id = business.id),
    case
      when business.status = 'trial'
        and business.trial_ends_at is not null
        and now() < business.trial_ends_at
        and (
          (timezone('America/Sao_Paulo', now()))::date
          - (timezone('America/Sao_Paulo', business.trial_started_at))::date
          + 1
        ) = 25
        then 'Dia 25: avisar no WhatsApp'
      when business.status = 'trial'
        and business.trial_ends_at is not null
        and now() < business.trial_ends_at
        and (
          (timezone('America/Sao_Paulo', now()))::date
          - (timezone('America/Sao_Paulo', business.trial_started_at))::date
          + 1
        ) = 29
        then 'Dia 29: avisar no WhatsApp'
      else ''
    end as notice,
    coalesce(activation.activated_by, ''),
    activation.activated_at,
    business.monthly_price_cents,
    business.founder
  from public.businesses as business
  left join lateral (
    select member.name, member.email
    from public.members as member
    where member.business_id = business.id
      and member.role = 'owner'
    order by member.user_id
    limit 1
  ) as owner on true
  left join lateral (
    select trial.code, trial.prospect_name, trial.prospect_whatsapp
    from public.trial_invites as trial
    where trial.used_by_business_id = business.id
    order by trial.used_at desc nulls last
    limit 1
  ) as invite on true
  left join lateral (
    select activated.activated_by, activated.activated_at
    from public.trial_activations as activated
    where activated.business_id = business.id
    order by activated.activated_at desc
    limit 1
  ) as activation on true
  order by business.trial_ends_at nulls last, business.name;
end;
$$;

create or replace function public.lab_open_invites(p_actor text default '')
returns table (
  code text,
  prospect_name text,
  prospect_whatsapp text,
  created_at timestamptz,
  expires_at timestamptz,
  created_by text,
  expired boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.lab_actor(p_actor);
  return query
  select
    invite.code,
    invite.prospect_name,
    invite.prospect_whatsapp,
    invite.created_at,
    invite.expires_at,
    invite.created_by,
    invite.expires_at <= now()
  from public.trial_invites as invite
  where invite.used_at is null
  order by invite.created_at desc;
end;
$$;

revoke all on function public.lab_create_trial_invite(text, text, int, text) from public, anon;
revoke all on function public.lab_activate_salon(uuid, timestamptz, text, text, integer, boolean) from public, anon;
revoke all on function public.lab_trial_roster(text) from public, anon;
revoke all on function public.lab_open_invites(text) from public, anon;
grant execute on function public.lab_create_trial_invite(text, text, int, text) to authenticated;
grant execute on function public.lab_activate_salon(uuid, timestamptz, text, text, integer, boolean) to authenticated;
grant execute on function public.lab_trial_roster(text) to authenticated;
grant execute on function public.lab_open_invites(text) to authenticated;

create or replace function public.evolua_whatsapp()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(whatsapp, '') from public.lab_settings where id = 1;
$$;

revoke all on function public.evolua_whatsapp() from public, anon;
grant execute on function public.evolua_whatsapp() to authenticated;

create or replace function public.slug_taken(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.businesses
    where slug = lower(btrim(coalesce(p_slug, '')))
      and id not in (select public.my_business_ids())
  );
$$;

revoke all on function public.slug_taken(text) from public, anon;
grant execute on function public.slug_taken(text) to authenticated;

create or replace function public.public_salon(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  biz public.businesses%rowtype;
  normalized text := lower(btrim(coalesce(p_slug, '')));
begin
  if normalized = '' or normalized !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' then
    return null;
  end if;
  select * into biz from public.businesses where slug = normalized;
  if biz.id is null or not public.business_is_open(biz.id) then
    return null;
  end if;
  return jsonb_build_object(
    'name', biz.name,
    'city', biz.city,
    'open_min', biz.open_min,
    'close_min', biz.close_min,
    'logo', biz.logo,
    'slug', biz.slug,
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', service.id,
        'name', service.name,
        'category', service.category,
        'minutes', service.minutes,
        'price', service.price,
        'return_days', service.return_days
      ) order by service.name)
      from public.services as service
      where service.business_id = biz.id
    ), '[]'::jsonb),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', person.id,
        'name', person.name,
        'color', person.color,
        'bookable', person.bookable,
        'work_start', person.work_start,
        'work_end', person.work_end
      ) order by person.name)
      from public.staff as person
      where person.business_id = biz.id
        and person.bookable
    ), '[]'::jsonb),
    'prices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'staff_id', price.staff_id,
        'service_id', price.service_id,
        'price', price.price
      ))
      from public.staff_prices as price
      join public.staff as person
        on person.business_id = price.business_id
       and person.id = price.staff_id
       and person.bookable
      where price.business_id = biz.id
    ), '[]'::jsonb)
  );
end;
$$;

drop function if exists public.busy_slots();

create or replace function public.busy_slots(p_slug text)
returns table (staff_id text, service_id text, date text, start text, status text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  bid uuid;
  normalized text := lower(btrim(coalesce(p_slug, '')));
begin
  if normalized = '' then
    return;
  end if;
  select id into bid from public.businesses where slug = normalized;
  if bid is null or not public.business_is_open(bid) then
    return;
  end if;
  return query
    select appointment.staff_id, appointment.service_id, appointment.date, appointment.start, appointment.status
    from public.appointments as appointment
    where appointment.business_id = bid
      and appointment.status <> 'cancelled';
end;
$$;

drop function if exists public.book_public(text, text, text, text, text, text, text);

create or replace function public.book_public(
  p_slug text,
  p_service_id text,
  p_staff_id text,
  p_date text,
  p_start text,
  p_name text,
  p_phone text,
  p_email text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid;
  normalized text := lower(btrim(coalesce(p_slug, '')));
  cid text := gen_random_uuid()::text;
  aid text := gen_random_uuid()::text;
  existing text;
  phone_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if normalized = '' then
    raise exception 'Peça o link do salão';
  end if;
  select id into bid from public.businesses where slug = normalized;
  if bid is null or not public.business_is_open(bid) then
    raise exception 'Este salão não está aceitando agendamentos';
  end if;
  if not exists (select 1 from public.services where business_id = bid and id = p_service_id) then
    raise exception 'Serviço inválido';
  end if;
  if not exists (select 1 from public.staff where business_id = bid and id = p_staff_id and bookable) then
    raise exception 'Profissional inválido';
  end if;
  if phone_digits <> '' then
    select id into existing from public.clients
    where business_id = bid and regexp_replace(phone, '\D', '', 'g') = phone_digits
    limit 1;
  end if;
  if existing is null then
    insert into public.clients (business_id, id, name, email, phone, notes, birthday, allergies, points, credit, created_at)
    values (bid, cid, coalesce(p_name, ''), coalesce(p_email, ''), coalesce(p_phone, ''), '', '', '', 0, 0, to_char(now(), 'YYYY-MM-DD'));
  else
    cid := existing;
  end if;
  insert into public.appointments (business_id, id, client_id, client_name, staff_id, service_id, date, start, status, notes)
  values (bid, aid, cid, coalesce(p_name, ''), p_staff_id, p_service_id, p_date, p_start, 'booked', 'Agendado pelo link');
  return aid;
end;
$$;

revoke all on function public.public_salon(text) from public;
revoke all on function public.busy_slots(text) from public;
revoke all on function public.book_public(text, text, text, text, text, text, text, text) from public;
grant execute on function public.public_salon(text) to anon, authenticated;
grant execute on function public.busy_slots(text) to anon, authenticated;
grant execute on function public.book_public(text, text, text, text, text, text, text, text) to anon, authenticated;

create or replace function public.create_invite(p_email text, p_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid;
  mail text := lower(btrim(coalesce(p_email, '')));
  new_id text := gen_random_uuid()::text;
begin
  select business_id into bid from public.members where user_id = (select auth.uid());
  if bid is null or public.my_role() not in ('owner', 'partner') then
    raise exception 'Sem permissão para convidar';
  end if;
  if not public.business_is_open(bid) then
    raise exception 'O teste terminou. Dá para ver o salão, mas não para alterar.';
  end if;
  if p_role not in ('partner', 'employee') then
    raise exception 'Escolha sócio ou empregado';
  end if;
  if mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Digite um e-mail válido';
  end if;
  if mail = public.user_email() then
    raise exception 'Você já entra neste salão';
  end if;
  if exists (
    select 1 from public.members
    where business_id = bid and lower(email) = mail and email <> ''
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

create or replace function public.revoke_invite(p_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid;
begin
  select business_id into bid from public.members where user_id = (select auth.uid());
  if bid is null or public.my_role() not in ('owner', 'partner') then
    raise exception 'Sem permissão para cancelar o convite';
  end if;
  if not public.business_is_open(bid) then
    raise exception 'O teste terminou. Dá para ver o salão, mas não para alterar.';
  end if;
  delete from public.invites
  where id = p_id and business_id = bid and accepted_at is null;
end;
$$;

create or replace function public.remove_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid;
  target_role text;
  target_business uuid;
begin
  select business_id into bid from public.members where user_id = (select auth.uid());
  if bid is null or public.my_role() <> 'owner' then
    raise exception 'Só o dono remove acessos';
  end if;
  if not public.business_is_open(bid) then
    raise exception 'O teste terminou. Dá para ver o salão, mas não para alterar.';
  end if;
  if p_user_id = (select auth.uid()) then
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
  delete from public.members where user_id = p_user_id;
end;
$$;

create or replace function public.accept_invite(p_id text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invites%rowtype;
  old_bid uuid;
  mail text := public.user_email();
begin
  select * into inv from public.invites where id = p_id and accepted_at is null;
  if inv.id is null then
    raise exception 'Convite não encontrado';
  end if;
  if mail = '' or lower(inv.email) <> mail then
    raise exception 'Este convite é de outro e-mail';
  end if;
  if not public.business_is_open(inv.business_id) then
    raise exception 'Esse salão não está aceitando novos acessos.';
  end if;
  select business_id into old_bid from public.members where user_id = (select auth.uid());
  perform set_config('frexa.member_write', '1', true);
  if old_bid is null then
    insert into public.members (user_id, business_id, role, email)
    values ((select auth.uid()), inv.business_id, inv.role, mail);
  else
    update public.members
      set business_id = inv.business_id, role = inv.role, email = mail
      where user_id = (select auth.uid());
  end if;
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

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'salon_settings', 'staff', 'services', 'staff_prices', 'products',
    'clients', 'appointments', 'sales', 'templates', 'documents', 'outreach',
    'waitlist', 'gift_cards', 'media'
  ]
  loop
    execute format('drop policy if exists member_all on public.%I', tbl);
    execute format('drop policy if exists anon_read on public.%I', tbl);
    execute format('drop policy if exists member_read on public.%I', tbl);
    execute format('drop policy if exists member_insert on public.%I', tbl);
    execute format('drop policy if exists member_update on public.%I', tbl);
    execute format('drop policy if exists member_delete on public.%I', tbl);
    execute format(
      'create policy member_read on public.%I for select to authenticated using (business_id in (select public.my_business_ids()))',
      tbl
    );
    execute format(
      'create policy member_insert on public.%I for insert to authenticated with check (business_id in (select public.my_business_ids()) and public.business_can_write(business_id))',
      tbl
    );
    execute format(
      'create policy member_update on public.%I for update to authenticated using (business_id in (select public.my_business_ids()) and public.business_can_write(business_id)) with check (business_id in (select public.my_business_ids()) and public.business_can_write(business_id))',
      tbl
    );
    execute format(
      'create policy member_delete on public.%I for delete to authenticated using (business_id in (select public.my_business_ids()) and public.business_can_write(business_id))',
      tbl
    );
  end loop;
end $$;

drop policy if exists member_all on public.businesses;
drop policy if exists member_insert on public.businesses;
drop policy if exists anon_read on public.businesses;
drop policy if exists member_read on public.businesses;
drop policy if exists member_update on public.businesses;
drop policy if exists member_delete on public.businesses;

create policy member_read on public.businesses for select to authenticated
  using (id in (select public.my_business_ids()));

create policy member_update on public.businesses for update to authenticated
  using (id in (select public.my_business_ids()) and public.business_can_write(id))
  with check (id in (select public.my_business_ids()) and public.business_can_write(id));

drop policy if exists anon_read on public.staff;
drop policy if exists anon_read on public.services;
drop policy if exists anon_read on public.staff_prices;

revoke select on public.businesses, public.services, public.staff, public.staff_prices from anon;

drop policy if exists member_update_self on public.members;
create policy member_update_self on public.members for update to authenticated
  using (user_id = (select auth.uid()) and public.business_can_write(business_id))
  with check (
    user_id = (select auth.uid())
    and business_id in (select public.my_business_ids())
    and role = public.my_role()
    and public.business_can_write(business_id)
  );

drop policy if exists member_insert on public.members;

drop policy if exists media_insert on storage.objects;
drop policy if exists media_update on storage.objects;
drop policy if exists media_delete on storage.objects;

create policy media_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'salon-media'
    and split_part(name, '/', 1) in (select id::text from public.my_business_ids() as ids(id))
    and public.business_can_write(public.safe_uuid(split_part(name, '/', 1)))
  );

create policy media_update on storage.objects for update to authenticated
  using (
    bucket_id = 'salon-media'
    and split_part(name, '/', 1) in (select id::text from public.my_business_ids() as ids(id))
    and public.business_can_write(public.safe_uuid(split_part(name, '/', 1)))
  )
  with check (
    bucket_id = 'salon-media'
    and split_part(name, '/', 1) in (select id::text from public.my_business_ids() as ids(id))
    and public.business_can_write(public.safe_uuid(split_part(name, '/', 1)))
  );

create policy media_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'salon-media'
    and split_part(name, '/', 1) in (select id::text from public.my_business_ids() as ids(id))
    and public.business_can_write(public.safe_uuid(split_part(name, '/', 1)))
  );

notify pgrst, 'reload schema';
