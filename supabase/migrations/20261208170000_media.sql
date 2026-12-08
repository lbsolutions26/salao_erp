-- Fotos e vídeos do salão. O arquivo em si fica no bucket privado salon-media.
-- A página pública não lê esta tabela.

create table if not exists public.media (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  owner_kind text not null check (owner_kind in ('client', 'appointment', 'service', 'product')),
  owner_id text not null,
  kind text not null check (kind in ('image', 'video')),
  name text not null default '',
  mime text not null default '',
  created_at text not null default '',
  primary key (business_id, id)
);

alter table public.media enable row level security;

drop policy if exists member_all on public.media;
create policy member_all on public.media for all to authenticated
  using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));

grant select, insert, update, delete on public.media to authenticated;

insert into storage.buckets (id, name, public)
values ('salon-media', 'salon-media', false)
on conflict (id) do update set public = false;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit'
  ) then
    update storage.buckets set file_size_limit = 41943040 where id = 'salon-media';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types'
  ) then
    update storage.buckets
      set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
      where id = 'salon-media';
  end if;
end $$;

drop policy if exists media_select on storage.objects;
drop policy if exists media_insert on storage.objects;
drop policy if exists media_update on storage.objects;
drop policy if exists media_delete on storage.objects;

create policy media_select on storage.objects for select to authenticated
  using (
    bucket_id = 'salon-media'
    and split_part(name, '/', 1) in (select id::text from public.my_business_ids() as ids(id))
  );

create policy media_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'salon-media'
    and split_part(name, '/', 1) in (select id::text from public.my_business_ids() as ids(id))
  );

create policy media_update on storage.objects for update to authenticated
  using (
    bucket_id = 'salon-media'
    and split_part(name, '/', 1) in (select id::text from public.my_business_ids() as ids(id))
  )
  with check (
    bucket_id = 'salon-media'
    and split_part(name, '/', 1) in (select id::text from public.my_business_ids() as ids(id))
  );

create policy media_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'salon-media'
    and split_part(name, '/', 1) in (select id::text from public.my_business_ids() as ids(id))
  );

notify pgrst, 'reload schema';
