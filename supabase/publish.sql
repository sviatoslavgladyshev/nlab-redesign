-- Publishing edits to the nLab from this site (Edge Function "nlab-publish").
--
-- The function saves an edit on the nLab through its ordinary edit form (supabase/functions/_shared/nlab-web.js),
-- so the nLab's own rules apply: page locks, spam checks, page history, nForum announcements. ncatlab.org
-- stays the source of truth: once the nLab has stored the edit, the function copies the stored page here.
--
-- Run once in the Supabase dashboard (SQL Editor) after content.sql and sync.sql. Safe to run again.

/* ---------------- every attempt, for rate limits, retries and support ---------------- */
create table if not exists public.nlab_publish_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  user_id     uuid references auth.users (id) on delete set null,
  request_id  text not null unique,           -- sent by the browser; a retry with the same id is not saved twice
  page_name   text not null,
  new_name    text,
  status      text not null default 'sending'
              check (status in ('sending', 'saved', 'conflict', 'locked', 'rejected', 'missing', 'failed')),
  error       text,
  result_name text,                            -- the page's name on the nLab after the save
  finished_at timestamptz
);
create index if not exists nlab_publish_log_user_at on public.nlab_publish_log (user_id, at desc);
alter table public.nlab_publish_log enable row level security;
drop policy if exists "own publish log" on public.nlab_publish_log;
create policy "own publish log" on public.nlab_publish_log for select to authenticated using (user_id = auth.uid());

/* ---------------- the copy here, after the nLab stored the edit ---------------- */
-- Called by the function with the service key. The page stays origin 'mirror' (the nLab owns it), so the
-- mirror sync keeps it up to date; a new page gets its nLab page id from the mirror sync by name.
create or replace function public.apply_nlab_publish(
  p_old_name text, p_name text, p_source text, p_kind text, p_summary text, p_fields integer,
  p_links text[], p_aliases text[], p_user uuid, p_author_name text, p_note text default '')
returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint;
begin
  select id into pid from pages where lower(name) = lower(btrim(coalesce(p_old_name, p_name))) for update;
  if pid is null then
    select id into pid from pages where lower(name) = lower(btrim(p_name)) for update;
  end if;
  if pid is null then
    insert into pages (name, source, kind, summary, fields, inbound, links, origin, nlab_revised_at, updated_at, updated_by, updated_by_name)
    values (btrim(p_name), p_source, coalesce(p_kind, 'c'), coalesce(p_summary, ''), coalesce(p_fields, 0), 0,
            coalesce(p_links, '{}'), 'mirror', now(), now(), p_user, p_author_name)
    returning id into pid;
  else
    -- a renamed page may leave an older row of the new name behind (mirror rows only)
    delete from pages where lower(name) = lower(btrim(p_name)) and id <> pid and origin = 'mirror';
    update pages set name = btrim(p_name), source = p_source, kind = coalesce(p_kind, kind),
                     summary = coalesce(nullif(p_summary, ''), summary),
                     fields = coalesce(nullif(p_fields, 0), fields), links = coalesce(p_links, links),
                     origin = 'mirror', nlab_blob = null,     -- the mirror's next commit for it is not skipped
                     nlab_revised_at = now(),                 -- the version just saved on the nLab
                     updated_at = now(), updated_by = p_user, updated_by_name = p_author_name
    where id = pid;
  end if;

  delete from page_aliases where page_id = pid;
  insert into page_aliases (alias, page_id)
  select distinct lower(btrim(a)), pid from unnest(coalesce(p_aliases, '{}')) a
  where btrim(a) <> '' and lower(btrim(a)) <> lower(btrim(p_name))
  on conflict (alias) do nothing;

  insert into revisions (page_id, source, author, author_name, note)
  values (pid, p_source, p_user, p_author_name, left(coalesce(p_note, ''), 500));
  return pid;
end $$;
revoke all on function public.apply_nlab_publish(text, text, text, text, text, integer, text[], text[], uuid, text, text) from public, anon, authenticated;
grant execute on function public.apply_nlab_publish(text, text, text, text, text, integer, text[], text[], uuid, text, text) to service_role;

-- The name a signed-in user publishes under on the nLab: their display name, or the name from their sign-in.
-- Never a part of their email address, which would become public in the nLab's page history; null if there is none.
create or replace function public.author_name_of(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(u.raw_user_meta_data ->> 'name'), ''))
  from auth.users u left join public.profiles p on p.user_id = u.id
  where u.id = p_user;
$$;
revoke all on function public.author_name_of(uuid) from public, anon, authenticated;
grant execute on function public.author_name_of(uuid) to service_role;
