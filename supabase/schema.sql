-- =========================================================================
-- MWAH website database (Supabase / Postgres)
--
-- Tables
--   admin_users      who may use /admin (linked to Supabase Auth users)
--   products         the catalog shown on the website
--   catalog_versions snapshot of the catalog after every admin save (undo)
--   orders           wholesale orders placed on /wholesale
-- Storage
--   media            public bucket for product images and videos
--
-- Visitors (anon key) can read visible products and place orders through
-- place_order(). Everything else requires a signed-in admin.
-- Safe to run more than once.
-- =========================================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------- admins
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;
grant execute on function public.is_admin() to anon, authenticated;

drop policy if exists "admins read admins" on public.admin_users;
create policy "admins read admins" on public.admin_users
  for select to authenticated using (public.is_admin());

-- ------------------------------------------------------------- products
create table if not exists public.products (
  slug             text primary key check (slug ~ '^[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$'),
  position         integer not null default 0,
  name             text not null check (char_length(name) between 1 and 80),
  type             text not null default 'HYBRID' check (type in ('SATIVA', 'HYBRID', 'INDICA')),
  vibe             text not null default '' check (char_length(vibe) <= 200),
  moods            text[] not null default '{}',
  video            text not null default '',
  poster           text not null default '',
  thumb            text not null default '',
  catalog_paper    boolean not null default true,
  catalog_alt      text not null default '',
  home_no_snippet  boolean not null default false,
  caption          text not null default '',
  description      text not null default '' check (char_length(description) <= 4000),
  images           jsonb not null default '[]' check (jsonb_typeof(images) = 'array'),
  specs            jsonb not null default '[]' check (jsonb_typeof(specs) = 'array'),
  faq              jsonb not null default '[]' check (jsonb_typeof(faq) = 'array'),
  title            text not null default '',
  meta_description text not null default '',
  hidden           boolean not null default false,
  sold_out         boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists products_position_idx on public.products (position);
alter table public.products enable row level security;

drop policy if exists "public reads visible products" on public.products;
create policy "public reads visible products" on public.products
  for select to anon, authenticated using (not hidden or public.is_admin());

drop policy if exists "admins write products" on public.products;
create policy "admins write products" on public.products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------- catalog history
create table if not exists public.catalog_versions (
  id         bigserial primary key,
  saved_at   timestamptz not null default now(),
  saved_by   uuid references auth.users (id) on delete set null,
  products   jsonb not null
);
alter table public.catalog_versions enable row level security;

drop policy if exists "admins read history" on public.catalog_versions;
create policy "admins read history" on public.catalog_versions
  for select to authenticated using (public.is_admin());

/** Replaces the whole catalog in one transaction and keeps a snapshot (last 25). */
create or replace function public.admin_save_catalog(items jsonb)
returns timestamptz
language plpgsql security definer set search_path = public
as $$
declare
  saved timestamptz := now();
begin
  if not public.is_admin() then raise exception 'not authorized' using errcode = '42501'; end if;
  if jsonb_typeof(items) <> 'array' then raise exception 'expected a list of products'; end if;
  if jsonb_array_length(items) > 200 then raise exception 'at most 200 products'; end if;

  delete from public.products
   where slug not in (select x->>'slug' from jsonb_array_elements(items) x);

  insert into public.products as p (
    slug, position, name, type, vibe, moods, video, poster, thumb, catalog_paper, catalog_alt,
    home_no_snippet, caption, description, images, specs, faq, title, meta_description, hidden, sold_out, updated_at)
  select
    x->>'slug', (ord - 1)::int, x->>'name', coalesce(x->>'type', 'HYBRID'), coalesce(x->>'vibe', ''),
    coalesce(array(select jsonb_array_elements_text(coalesce(x->'moods', '[]'))), '{}'),
    coalesce(x->>'video', ''), coalesce(x->>'poster', ''), coalesce(x->>'thumb', ''),
    coalesce((x->>'catalogPaper')::boolean, true), coalesce(x->>'catalogAlt', ''),
    coalesce((x->>'homeNoSnippet')::boolean, false), coalesce(x->>'caption', ''), coalesce(x->>'description', ''),
    coalesce(x->'images', '[]'), coalesce(x->'specs', '[]'), coalesce(x->'faq', '[]'),
    coalesce(x->>'title', ''), coalesce(x->>'metaDescription', ''),
    coalesce((x->>'hidden')::boolean, false), coalesce((x->>'soldOut')::boolean, false), saved
  from jsonb_array_elements(items) with ordinality as t(x, ord)
  on conflict (slug) do update set
    position = excluded.position, name = excluded.name, type = excluded.type, vibe = excluded.vibe,
    moods = excluded.moods, video = excluded.video, poster = excluded.poster, thumb = excluded.thumb,
    catalog_paper = excluded.catalog_paper, catalog_alt = excluded.catalog_alt,
    home_no_snippet = excluded.home_no_snippet, caption = excluded.caption, description = excluded.description,
    images = excluded.images, specs = excluded.specs, faq = excluded.faq, title = excluded.title,
    meta_description = excluded.meta_description, hidden = excluded.hidden, sold_out = excluded.sold_out,
    updated_at = excluded.updated_at;

  insert into public.catalog_versions (saved_at, saved_by, products) values (saved, auth.uid(), items);
  delete from public.catalog_versions
   where id not in (select id from public.catalog_versions order by id desc limit 25);
  return saved;
end;
$$;
revoke execute on function public.admin_save_catalog(jsonb) from public, anon;
grant execute on function public.admin_save_catalog(jsonb) to authenticated;

-- ------------------------------------------------------------- orders
create table if not exists public.orders (
  ref         text primary key,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  status      text not null default 'new' check (status in ('new', 'confirmed', 'shipped', 'completed', 'cancelled')),
  business    text not null,
  license     text not null,
  contact     text not null,
  email       text not null,
  phone       text not null,
  address     text not null,
  city        text not null,
  state       text not null,
  zip         text not null default '',
  notes       text not null default '',
  lines       jsonb not null check (jsonb_typeof(lines) = 'array'),
  total_units integer not null,
  emailed     boolean not null default false,
  admin_note  text not null default ''
);
create index if not exists orders_created_idx on public.orders (created_at desc);
alter table public.orders enable row level security;

drop policy if exists "admins read orders" on public.orders;
create policy "admins read orders" on public.orders
  for select to authenticated using (public.is_admin());
drop policy if exists "admins update orders" on public.orders;
create policy "admins update orders" on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete orders" on public.orders;
create policy "admins delete orders" on public.orders
  for delete to authenticated using (public.is_admin());

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end;
$$;
drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

/**
 * Called by the wholesale page (no sign-in). Validates the order, stores it
 * and returns its reference. Visitors can't read orders back.
 */
create or replace function public.place_order(payload jsonb)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  ref text;
  clean_lines jsonb;
  units integer;
  f text;
  v jsonb := coalesce(payload, '{}');
begin
  if coalesce(v->>'hp', '') <> '' then return 'WO-' || to_char(now(), 'YYMMDD') || '-XXXXXX'; end if; -- honeypot
  if coalesce((v->>'attest')::boolean, false) is not true then raise exception 'license attestation required'; end if;
  foreach f in array array['business', 'license', 'contact', 'email', 'phone', 'address', 'city', 'state'] loop
    if btrim(coalesce(v->>f, '')) = '' then raise exception 'missing %', f; end if;
  end loop;
  if (v->>'email') !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then raise exception 'invalid email'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'slug', left(l->>'slug', 48), 'name', left(l->>'name', 80), 'type', left(coalesce(l->>'type', ''), 20),
           'units', (l->>'units')::int)), '[]'),
         coalesce(sum((l->>'units')::int), 0)
    into clean_lines, units
    from (select l from jsonb_array_elements(coalesce(v->'lines', '[]')) l limit 50) s
   where (l->>'slug') ~ '^[a-z0-9-]{1,48}$'
     and coalesce(l->>'name', '') <> ''
     and (l->>'units') ~ '^[0-9]{1,4}$' and (l->>'units')::int > 0;
  if jsonb_array_length(clean_lines) = 0 then raise exception 'order has no items'; end if;

  -- basic flood protection
  if (select count(*) from public.orders where created_at > now() - interval '1 minute') > 30 then
    raise exception 'too many orders, try again shortly';
  end if;

  ref := 'WO-' || to_char(now() at time zone 'utc', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.orders (ref, business, license, contact, email, phone, address, city, state, zip, notes, lines, total_units)
  values (
    ref, left(btrim(v->>'business'), 160), left(btrim(v->>'license'), 40), left(btrim(v->>'contact'), 120),
    lower(left(btrim(v->>'email'), 254)), left(btrim(v->>'phone'), 40), left(btrim(v->>'address'), 200),
    left(btrim(v->>'city'), 100), left(btrim(v->>'state'), 40), left(btrim(coalesce(v->>'zip', '')), 10),
    left(coalesce(v->>'notes', ''), 2000), clean_lines, units);
  return ref;
end;
$$;
grant execute on function public.place_order(jsonb) to anon, authenticated;

/** The wholesale page calls this after the order email went out. Only recent orders, only this flag. */
create or replace function public.mark_order_emailed(order_ref text)
returns void
language sql security definer set search_path = public
as $$
  update public.orders set emailed = true
   where ref = order_ref and created_at > now() - interval '15 minutes';
$$;
grant execute on function public.mark_order_emailed(text) to anon, authenticated;

-- ------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "admins list media" on storage.objects;
create policy "admins list media" on storage.objects
  for select to authenticated using (bucket_id = 'media' and public.is_admin());
drop policy if exists "admins upload media" on storage.objects;
create policy "admins upload media" on storage.objects
  for insert to authenticated with check (bucket_id = 'media' and public.is_admin());
drop policy if exists "admins update media" on storage.objects;
create policy "admins update media" on storage.objects
  for update to authenticated using (bucket_id = 'media' and public.is_admin());
drop policy if exists "admins delete media" on storage.objects;
create policy "admins delete media" on storage.objects
  for delete to authenticated using (bucket_id = 'media' and public.is_admin());

-- ------------------------------------------------------------- table privileges
-- (new Supabase projects don't grant these automatically; RLS above still decides which rows)
grant usage on schema public to anon, authenticated;
grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
grant select on public.catalog_versions to authenticated;
grant select, update, delete on public.orders to authenticated;
grant select on public.admin_users to authenticated;
