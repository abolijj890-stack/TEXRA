drop policy if exists texra_story_media_upload_own on storage.objects;
create policy texra_story_media_upload_own on storage.objects
for insert to authenticated
with check (
  bucket_id = 'texra-private-media'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] = 'stories'
  and storage.extension(name) in ('jpg','jpeg','png','webp','gif','heic','heif','mp4','webm')
);