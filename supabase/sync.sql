-- Keeping the site's copy of the nLab up to date, automatically, in two ways:
--
-- * "nlab-live-sync", every minute: reads ncatlab.org's own list of recently changed pages (its cached
--   Atom feed, about 8 KB) and fetches the pages that changed. Edits reach this site within about a minute.
-- * "nlab-mirror-sync", every 15 minutes: the public mirror on GitHub (github.com/ncatlab/nlab-content: one
--   commit per revision). The mirror runs about 5 hours behind ncatlab.org (checked 2026-12-09: a revision
--   of 12:50 UTC was committed at 17:50 UTC), but it has every revision, page ids, renames and deletions,
--   so it is the safety net for anything the live sync missed.
-- Each page remembers the nLab time of the version it holds (nlab_revised_at), so the mirror never replaces
-- a newer version with an older one.
--
-- Run once in the Supabase dashboard (SQL Editor) after content.sql and rag.sql. Safe to run again.
-- Before the schedule at the bottom works, deploy the function and store its secret (see the end).

/* ---------------- pages: which nLab page each row is ---------------- */
alter table public.pages add column if not exists nlab_page_id   integer;  -- the page's id on ncatlab.org
alter table public.pages add column if not exists nlab_blob      text;     -- git id of its source in the mirror, to skip unchanged pages
alter table public.pages add column if not exists nlab_synced_at timestamptz;
alter table public.pages add column if not exists nlab_revised_at timestamptz;  -- when the nLab saved the version held here
create unique index if not exists pages_nlab_page_id_key on public.pages (nlab_page_id);

-- The mirror keeps each page in pages/…/<page id>/, so every imported page already knows its id.
update public.pages set nlab_page_id = substring(mirror_dir from '(\d+)$')::integer
where nlab_page_id is null and origin = 'mirror' and mirror_dir ~ '\d+$';

/* ---------------- where the sync is, and what it did ---------------- */
create table if not exists public.sync_state (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.sync_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  from_commit text,
  to_commit  text,
  changed    integer not null default 0,
  deleted    integer not null default 0,
  skipped    integer not null default 0,
  embedded   integer not null default 0,
  error      text
);
alter table public.sync_log add column if not exists source text not null default 'mirror';  -- mirror | live
-- only the server (service key) reads or writes these
alter table public.sync_state enable row level security;
alter table public.sync_log enable row level security;

-- Start from the mirror commit the pages were imported from (public/snapshot/nlab-index.json → "commit"),
-- so the first run catches up on every edit made since.
insert into public.sync_state (key, value) values ('mirror_commit', '6c3aba8d9fc344d7b49c29683be6f151f34734e1')
on conflict (key) do nothing;

/* ---------------- applying changes from the mirror ---------------- */
-- rows: [{ page_id, name, source, kind, summary, fields, links[], aliases[], dir, blob, revised_at }]
-- deleted: page ids whose page is gone from the nLab
-- Pages edited on this site (origin 'site') are never overwritten.
create or replace function public.sync_mirror_pages(rows jsonb, deleted integer[] default '{}')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  target pages%rowtype;
  dup pages%rowtype;
  pid integer;
  rev timestamptz;
  new_name text;
  n_changed integer := 0;
  n_skipped integer := 0;
  n_deleted integer := 0;
begin
  for r in select * from jsonb_array_elements(coalesce(rows, '[]'::jsonb)) loop
    pid := (r ->> 'page_id')::integer;
    new_name := btrim(r ->> 'name');
    if pid is null or new_name is null or new_name = '' then n_skipped := n_skipped + 1; continue; end if;

    -- the row for this nLab page: by id, or an imported row of the same name that doesn't know its id yet
    select * into target from pages where nlab_page_id = pid;
    if not found then
      select * into target from pages where lower(name) = lower(new_name) and nlab_page_id is null;
    end if;
    if found and target.origin = 'site' then n_skipped := n_skipped + 1; continue; end if; -- written here: leave it
    rev := nullif(r ->> 'revised_at', '')::timestamptz;

    -- another row already has this name (an older copy of a page that is gone or renamed on the nLab)
    if exists (select 1 from pages where lower(name) = lower(new_name) and id is distinct from target.id and origin = 'site') then
      n_skipped := n_skipped + 1; continue;
    end if;
    select * into dup from pages where lower(name) = lower(new_name) and id is distinct from target.id and origin = 'mirror' limit 1;
    if dup.id is not null and target.id is not null and dup.nlab_revised_at is not null and (rev is null or dup.nlab_revised_at > rev) then
      -- a rename the live sync already saw under the new name, with newer text: keep that text, give it this page id
      delete from pages where id = dup.id;
      update pages set name = dup.name, source = dup.source, kind = dup.kind, summary = dup.summary, fields = dup.fields,
                       links = dup.links, nlab_revised_at = dup.nlab_revised_at, mirror_dir = coalesce(r ->> 'dir', mirror_dir),
                       nlab_page_id = pid, nlab_blob = null, nlab_synced_at = now(), updated_at = now()
      where id = target.id;
      n_changed := n_changed + 1;
      continue;
    end if;
    delete from pages where lower(name) = lower(new_name) and id is distinct from target.id and origin = 'mirror';

    -- the live sync already has a newer version of this page: only fill in what the mirror knows better
    if target.id is not null and target.nlab_revised_at is not null and rev is not null and target.nlab_revised_at > rev then
      update pages set nlab_page_id = pid, mirror_dir = coalesce(r ->> 'dir', mirror_dir) where id = target.id;
      n_skipped := n_skipped + 1;
      continue;
    end if;

    if target.id is not null then
      if target.nlab_blob is not distinct from (r ->> 'blob') and target.name = new_name then continue; end if; -- already current
      update pages set
        name = new_name, source = coalesce(r ->> 'source', ''), kind = coalesce(r ->> 'kind', 'c'),
        summary = coalesce(r ->> 'summary', ''),
        fields = coalesce(nullif((r ->> 'fields')::integer, 0), fields),  -- people get fields from their citers in the full build
        links = coalesce(array(select jsonb_array_elements_text(r -> 'links')), '{}'),
        mirror_dir = coalesce(r ->> 'dir', mirror_dir), nlab_page_id = pid, nlab_blob = r ->> 'blob',
        nlab_revised_at = coalesce(rev, nlab_revised_at), nlab_synced_at = now(), updated_at = now()
      where id = target.id;
    else
      insert into pages (name, source, kind, summary, fields, inbound, links, mirror_dir, origin, nlab_page_id, nlab_blob, nlab_revised_at, nlab_synced_at, updated_at)
      values (new_name, coalesce(r ->> 'source', ''), coalesce(r ->> 'kind', 'c'), coalesce(r ->> 'summary', ''),
              coalesce((r ->> 'fields')::integer, 0), 0, coalesce(array(select jsonb_array_elements_text(r -> 'links')), '{}'),
              r ->> 'dir', 'mirror', pid, r ->> 'blob', rev, now(), now())
      returning * into target;
    end if;

    -- alternative names ([[!redirects …]])
    delete from page_aliases where page_id = target.id;
    insert into page_aliases (alias, page_id)
    select distinct lower(btrim(a)), target.id from jsonb_array_elements_text(coalesce(r -> 'aliases', '[]'::jsonb)) a
    where btrim(a) <> '' and lower(btrim(a)) <> lower(new_name)
    on conflict (alias) do nothing;

    n_changed := n_changed + 1;
  end loop;

  delete from pages where nlab_page_id = any(coalesce(deleted, '{}')) and origin = 'mirror';
  get diagnostics n_deleted = row_count;

  return jsonb_build_object('changed', n_changed, 'skipped', n_skipped, 'deleted', n_deleted);
end $$;

revoke all on function public.sync_mirror_pages(jsonb, integer[]) from public, anon, authenticated;
grant execute on function public.sync_mirror_pages(jsonb, integer[]) to service_role;

/* ---------------- applying changes seen on ncatlab.org itself ---------------- */
-- rows: [{ name, source, kind, summary, fields, links[], aliases[], revised_at }], from "nlab-live-sync".
-- By name (the live list has no page ids; the mirror fills them in later). Pages edited on this site
-- (origin 'site') are never overwritten, and a version is only replaced by a newer one.
create or replace function public.sync_live_pages(rows jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  target pages%rowtype;
  new_name text;
  rev timestamptz;
  n_changed integer := 0;
  n_skipped integer := 0;
begin
  for r in select * from jsonb_array_elements(coalesce(rows, '[]'::jsonb)) loop
    new_name := btrim(r ->> 'name');
    rev := nullif(r ->> 'revised_at', '')::timestamptz;
    if new_name is null or new_name = '' or rev is null then n_skipped := n_skipped + 1; continue; end if;

    select * into target from pages where lower(name) = lower(new_name) order by (origin = 'site') desc limit 1;
    if found and target.origin = 'site' then n_skipped := n_skipped + 1; continue; end if;
    if found and target.nlab_revised_at is not null and target.nlab_revised_at >= rev then n_skipped := n_skipped + 1; continue; end if;

    if found then
      update pages set name = new_name, source = coalesce(r ->> 'source', ''), kind = coalesce(r ->> 'kind', kind),
        summary = coalesce(r ->> 'summary', ''),
        fields = coalesce(nullif((r ->> 'fields')::integer, 0), fields),
        links = coalesce(array(select jsonb_array_elements_text(r -> 'links')), '{}'),
        nlab_revised_at = rev, nlab_synced_at = now(), updated_at = now()
      where id = target.id;
    else
      insert into pages (name, source, kind, summary, fields, inbound, links, origin, nlab_revised_at, nlab_synced_at, updated_at)
      values (new_name, coalesce(r ->> 'source', ''), coalesce(r ->> 'kind', 'c'), coalesce(r ->> 'summary', ''),
              coalesce((r ->> 'fields')::integer, 0), 0, coalesce(array(select jsonb_array_elements_text(r -> 'links')), '{}'),
              'mirror', rev, now(), now())
      returning * into target;
    end if;

    delete from page_aliases where page_id = target.id;
    insert into page_aliases (alias, page_id)
    select distinct lower(btrim(a)), target.id from jsonb_array_elements_text(coalesce(r -> 'aliases', '[]'::jsonb)) a
    where btrim(a) <> '' and lower(btrim(a)) <> lower(new_name)
    on conflict (alias) do nothing;

    n_changed := n_changed + 1;
  end loop;
  return jsonb_build_object('changed', n_changed, 'skipped', n_skipped);
end $$;

revoke all on function public.sync_live_pages(jsonb) from public, anon, authenticated;
grant execute on function public.sync_live_pages(jsonb) to service_role;

-- which of these pages (by name) the site holds, and the nLab time of its version
create or replace function public.live_page_times(names text[])
returns table (name text, origin text, nlab_revised_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.name, p.origin, p.nlab_revised_at from pages p where lower(p.name) = any(select lower(n) from unnest(names) n)
$$;
revoke all on function public.live_page_times(text[]) from public, anon, authenticated;
grant execute on function public.live_page_times(text[]) to service_role;

/* ---------------- the schedule: every 15 minutes (mirror) and every minute (live) ---------------- */
-- Needs: Database → Extensions → enable "pg_cron" and "pg_net" (or the two lines below), and the
-- function's secret stored in the Vault once:
--   select vault.create_secret('<the same value as the function secret SYNC_SECRET>', 'nlab_sync_secret');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('nlab-mirror-sync') where exists (select 1 from cron.job where jobname = 'nlab-mirror-sync');
select cron.schedule('nlab-mirror-sync', '7,22,37,52 * * * *', $job$
  select net.http_post(
    url := 'https://gybijkpzmjcxtabujyjy.supabase.co/functions/v1/nlab-mirror-sync',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'nlab_sync_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
$job$);

select cron.unschedule('nlab-live-sync') where exists (select 1 from cron.job where jobname = 'nlab-live-sync');
select cron.schedule('nlab-live-sync', '* * * * *', $job$
  select net.http_post(
    url := 'https://gybijkpzmjcxtabujyjy.supabase.co/functions/v1/nlab-live-sync',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'nlab_sync_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000);
$job$);
-- To pause the live sync:  select cron.unschedule('nlab-live-sync');

-- To see what they did:  select * from sync_log order by id desc limit 20;
