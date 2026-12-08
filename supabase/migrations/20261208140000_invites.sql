-- Convite para o mesmo salão. Quem ainda não tem conta entra na empresa do convite.
-- Quem já tem conta vazia também passa para essa empresa no próximo login.

alter table public.members add column if not exists email text not null default '';
alter table public.members add column if not exists name text not null default '';

update public.members as member
set email = lower(users.email)
from auth.users as users
where member.user_id = users.id
  and member.email = ''
  and users.email is not null;

create table if not exists public.invites (
  id text primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  email text not null,
  role text not null check (role in ('partner', 'employee')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

create unique index if not exists invites_pending_email
  on public.invites (business_id, lower(email))
  where accepted_at is null;

alter table public.invites enable row level security;

create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.members where user_id = auth.uid() limit 1;
$$;

revoke all on function public.my_role() from public;
grant execute on function public.my_role() to authenticated;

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

  bid := gen_random_uuid();
  insert into public.businesses (id, name) values (bid, 'Meu salão');
  insert into public.members (user_id, business_id, role, email, name)
  values (new.id, bid, 'owner', lower(coalesce(new.email, '')), display_name);
  insert into public.salon_settings (business_id) values (bid);
  return new;
end;
$$;

create or replace function public.user_email()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select lower(coalesce(email, '')) from auth.users where id = auth.uid();
$$;

revoke all on function public.user_email() from public;
grant execute on function public.user_email() to authenticated;

create or replace function public.create_invite(p_email text, p_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid;
  mail text := lower(trim(coalesce(p_email, '')));
  new_id text := gen_random_uuid()::text;
begin
  select business_id into bid from public.members where user_id = auth.uid();
  if bid is null or public.my_role() not in ('owner', 'partner') then
    raise exception 'Sem permissão para convidar';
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
  select business_id into bid from public.members where user_id = auth.uid();
  if bid is null or public.my_role() not in ('owner', 'partner') then
    raise exception 'Sem permissão para cancelar o convite';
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
  select business_id into bid from public.members where user_id = auth.uid();
  if bid is null or public.my_role() <> 'owner' then
    raise exception 'Só o dono remove acessos';
  end if;
  if p_user_id = auth.uid() then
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
  select business_id into old_bid from public.members where user_id = auth.uid();
  perform set_config('frexa.member_write', '1', true);
  if old_bid is null then
    insert into public.members (user_id, business_id, role, email)
    values (auth.uid(), inv.business_id, inv.role, mail);
  else
    update public.members
      set business_id = inv.business_id, role = inv.role, email = mail
      where user_id = auth.uid();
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

create or replace function public.guard_member_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('frexa.member_write', true), '') = '1' then
    return new;
  end if;
  if new.user_id is distinct from old.user_id
     or new.business_id is distinct from old.business_id
     or new.role is distinct from old.role then
    raise exception 'Não altere o acesso por aqui';
  end if;
  if new.email is distinct from old.email and lower(new.email) is distinct from public.user_email() then
    raise exception 'Não altere o e-mail por aqui';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_member_update on public.members;
create trigger guard_member_update
  before update on public.members
  for each row
  execute function public.guard_member_update();

revoke all on function public.guard_member_update() from public, anon, authenticated;

create or replace function public.my_pending_invites()
returns table (id text, business_name text, email text, role text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select invites.id, businesses.name, invites.email, invites.role, invites.created_at
  from public.invites as invites
  join public.businesses as businesses on businesses.id = invites.business_id
  where invites.accepted_at is null
    and public.user_email() <> ''
    and lower(invites.email) = public.user_email()
  order by invites.created_at desc;
$$;

revoke all on function public.create_invite(text, text) from public, anon;
revoke all on function public.revoke_invite(text) from public, anon;
revoke all on function public.remove_member(uuid) from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.my_pending_invites() from public, anon;
revoke all on function public.my_role() from anon;
revoke all on function public.user_email() from anon;
grant execute on function public.create_invite(text, text) to authenticated;
grant execute on function public.revoke_invite(text) to authenticated;
grant execute on function public.remove_member(uuid) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.my_pending_invites() to authenticated;

drop policy if exists member_all on public.members;
drop policy if exists member_read on public.members;
drop policy if exists member_insert on public.members;
drop policy if exists member_update_self on public.members;

create policy member_read on public.members for select to authenticated
  using (business_id in (select public.my_business_ids()));

create policy member_insert on public.members for insert to authenticated
  with check (
    user_id = auth.uid()
    and not exists (select 1 from public.members as current_member where current_member.user_id = auth.uid())
  );

create policy member_update_self on public.members for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and business_id in (select public.my_business_ids())
    and role = public.my_role()
  );

drop policy if exists invite_read on public.invites;
drop policy if exists invite_write on public.invites;

create policy invite_read on public.invites for select to authenticated
  using (business_id in (select public.my_business_ids()));

grant select, insert, update, delete on public.invites to authenticated;
grant select, insert, update, delete on public.members to authenticated;

notify pgrst, 'reload schema';
