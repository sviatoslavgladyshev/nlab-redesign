-- Pictures of pages (src/core/images.js). Run once in the SQL editor, or with `supabase db query --linked`.
-- Everyone can see them; signed-in people add them, each in a folder of their own; 5 MB at most, no SVG (it can hold scripts).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('page-images', 'page-images', true, 5242880, array['image/webp', 'image/png', 'image/jpeg', 'image/gif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "page images: add own" on storage.objects;
create policy "page images: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'page-images' and (storage.foldername(name))[1] = auth.uid()::text);
