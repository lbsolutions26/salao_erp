-- Frexa: cole este arquivo no SQL Editor do Supabase e execute uma vez.
-- A chave anon fica no navegador. O RLS abaixo é o que separa os salões.

create extension if not exists pgcrypto;

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Meu salão',
  phone text not null default '',
  city text not null default '',
  open_min int not null default 480,
  close_min int not null default 1200,
  demo boolean not null default false
);

create table if not exists public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  role text not null default 'owner'
);

create table if not exists public.salon_settings (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  crm jsonb not null default '{}'::jsonb,
  loyalty jsonb not null default '{}'::jsonb
);

create table if not exists public.staff (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  name text not null,
  role text not null default '',
  color text not null default '#6d4aff',
  email text not null default '',
  phone text not null default '',
  bookable boolean not null default true,
  work_start text not null default '09:00',
  work_end text not null default '18:00',
  commission_percent numeric not null default 0,
  primary key (business_id, id)
);

create table if not exists public.services (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  name text not null,
  category text not null default '',
  minutes int not null default 60,
  price numeric not null default 0,
  return_days int not null default 0,
  primary key (business_id, id)
);

create table if not exists public.staff_prices (
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id text not null,
  service_id text not null,
  price numeric not null,
  primary key (business_id, staff_id, service_id)
);

create table if not exists public.products (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  name text not null,
  price numeric not null default 0,
  stock int not null default 0,
  primary key (business_id, id)
);

create table if not exists public.clients (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  name text not null,
  email text not null default '',
  phone text not null default '',
  notes text not null default '',
  birthday text not null default '',
  allergies text not null default '',
  points int not null default 0,
  credit numeric not null default 0,
  created_at text not null default '',
  primary key (business_id, id)
);

create table if not exists public.appointments (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  client_id text,
  client_name text not null default '',
  staff_id text not null,
  service_id text not null,
  date text not null,
  start text not null,
  status text not null default 'booked',
  notes text not null default '',
  primary key (business_id, id)
);

create table if not exists public.sales (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  appointment_id text,
  client_id text,
  client_name text not null default '',
  staff_id text not null default '',
  items jsonb not null default '[]'::jsonb,
  tip numeric not null default 0,
  discount numeric not null default 0,
  method text not null default 'pix',
  total numeric not null default 0,
  points_used int not null default 0,
  points_earned int not null default 0,
  credit_used numeric not null default 0,
  gift_card_id text,
  gift_used numeric not null default 0,
  commission numeric not null default 0,
  refunded_at text not null default '',
  refund_reason text not null default '',
  created_at text not null default '',
  primary key (business_id, id)
);

create table if not exists public.templates (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  name text not null,
  body text not null default '',
  fields jsonb not null default '[]'::jsonb,
  primary key (business_id, id)
);

create table if not exists public.documents (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  template_id text not null default '',
  template_name text not null default '',
  body text not null default '',
  client_id text,
  client_name text not null default '',
  appointment_id text,
  answers jsonb not null default '[]'::jsonb,
  signature text not null default '',
  created_at text not null default '',
  signed_at text not null default '',
  primary key (business_id, id)
);

create table if not exists public.outreach (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  client_id text not null,
  kind text not null,
  ref text not null,
  at text not null default '',
  primary key (business_id, id)
);

create table if not exists public.waitlist (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  client_id text,
  client_name text not null default '',
  phone text not null default '',
  service_id text not null default '',
  staff_id text not null default '',
  date text not null default '',
  note text not null default '',
  created_at text not null default '',
  primary key (business_id, id)
);

create table if not exists public.gift_cards (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  code text not null,
  initial numeric not null default 0,
  balance numeric not null default 0,
  client_id text,
  created_at text not null default '',
  primary key (business_id, id)
);

create index if not exists appointments_day on public.appointments (business_id, date);

alter table public.businesses enable row level security;
alter table public.members enable row level security;
alter table public.salon_settings enable row level security;
alter table public.staff enable row level security;
alter table public.services enable row level security;
alter table public.staff_prices enable row level security;
alter table public.products enable row level security;
alter table public.clients enable row level security;
alter table public.appointments enable row level security;
alter table public.sales enable row level security;
alter table public.templates enable row level security;
alter table public.documents enable row level security;
alter table public.outreach enable row level security;
alter table public.waitlist enable row level security;
alter table public.gift_cards enable row level security;

create or replace function public.my_business_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select business_id from public.members where user_id = auth.uid();
$$;

revoke all on function public.my_business_ids() from public;
grant execute on function public.my_business_ids() to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid := gen_random_uuid();
begin
  insert into public.businesses (id, name) values (bid, 'Meu salão');
  insert into public.members (user_id, business_id, role) values (new.id, bid, 'owner');
  insert into public.salon_settings (business_id) values (bid);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.busy_slots()
returns table (staff_id text, service_id text, date text, start text, status text)
language sql
stable
security definer
set search_path = public
as $$
  select a.staff_id, a.service_id, a.date, a.start, a.status
  from public.appointments a
  where a.status <> 'cancelled';
$$;

create or replace function public.book_public(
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
  cid text := gen_random_uuid()::text;
  aid text := gen_random_uuid()::text;
  existing text;
  phone_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  select id into bid from public.businesses limit 1;
  if bid is null then
    raise exception 'Salão indisponível';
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

revoke all on function public.busy_slots() from public;
revoke all on function public.book_public(text, text, text, text, text, text, text) from public;
grant execute on function public.busy_slots() to anon, authenticated;
grant execute on function public.book_public(text, text, text, text, text, text, text) to anon, authenticated;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'businesses', 'members', 'salon_settings', 'staff', 'services', 'staff_prices', 'products',
    'clients', 'appointments', 'sales', 'templates', 'documents', 'outreach', 'waitlist', 'gift_cards'
  ]
  loop
    execute format('drop policy if exists member_all on public.%I', tbl);
    execute format('drop policy if exists anon_read on public.%I', tbl);
    execute format('drop policy if exists member_insert on public.%I', tbl);
  end loop;
end $$;

create policy member_all on public.businesses for all to authenticated
  using (id in (select public.my_business_ids()))
  with check (id in (select public.my_business_ids()));
create policy member_insert on public.businesses for insert to authenticated with check (true);

create policy member_all on public.members for select to authenticated using (user_id = auth.uid());
create policy member_insert on public.members for insert to authenticated with check (user_id = auth.uid());

create policy member_all on public.salon_settings for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));

create policy member_all on public.staff for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy anon_read on public.staff for select to anon using (bookable = true);

create policy member_all on public.services for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy anon_read on public.services for select to anon using (true);

create policy member_all on public.staff_prices for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy anon_read on public.staff_prices for select to anon using (true);

create policy anon_read on public.businesses for select to anon using (true);

create policy member_all on public.products for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy member_all on public.clients for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy member_all on public.appointments for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy member_all on public.sales for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy member_all on public.templates for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy member_all on public.documents for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy member_all on public.outreach for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy member_all on public.waitlist for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));
create policy member_all on public.gift_cards for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));

grant select on public.businesses, public.services, public.staff, public.staff_prices to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
