create table if not exists public.texra_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_path text not null unique,
  media_type text not null check (media_type in ('image','video')),
  caption text not null default '' check (char_length(caption) <= 300),
  audience text not null default 'everyone' check (audience in ('everyone','contacts')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint texra_stories_media_path_owner check (media_path like user_id::text || '/stories/%')
);
create index if not exists texra_stories_active_idx on public.texra_stories (expires_at, user_id);

create table if not exists public.texra_story_views (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.texra_stories(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (story_id, viewer_id)
);
create index if not exists texra_story_views_story_idx on public.texra_story_views (story_id, viewed_at desc);

create or replace function private.texra_can_view_story(p_owner_id uuid, p_audience text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    auth.uid() is not null
    and (
      auth.uid() = p_owner_id
      or (
        (p_audience = 'everyone' or (
          p_audience = 'contacts'
          and exists (
            select 1 from public.texra_contacts c
            where c.owner_id = p_owner_id and c.contact_user_id = auth.uid()
          )
        ))
        and not exists (
          select 1 from public.texra_user_blocks b
          where (b.blocker_id = p_owner_id and b.blocked_id = auth.uid())
             or (b.blocker_id = auth.uid() and b.blocked_id = p_owner_id)
        )
      )
    );
$$;
grant execute on function private.texra_can_view_story(uuid,text) to authenticated;

alter table public.texra_stories enable row level security;
alter table public.texra_story_views enable row level security;
revoke all on public.texra_stories from anon, authenticated;
revoke all on public.texra_story_views from anon, authenticated;
grant select, insert, update, delete on public.texra_stories to authenticated;
grant select, insert on public.texra_story_views to authenticated;

drop policy if exists texra_stories_select_visible on public.texra_stories;
create policy texra_stories_select_visible on public.texra_stories
for select to authenticated
using (expires_at > now() and private.texra_can_view_story(user_id, audience));

drop policy if exists texra_stories_insert_own on public.texra_stories;
create policy texra_stories_insert_own on public.texra_stories
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and media_path like (select auth.uid())::text || '/stories/%'
  and expires_at > now()
  and expires_at <= now() + interval '25 hours'
);

drop policy if exists texra_stories_update_own on public.texra_stories;
create policy texra_stories_update_own on public.texra_stories
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists texra_stories_delete_own on public.texra_stories;
create policy texra_stories_delete_own on public.texra_stories
for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists texra_story_views_select_owner on public.texra_story_views;
create policy texra_story_views_select_owner on public.texra_story_views
for select to authenticated
using (exists (
  select 1 from public.texra_stories s
  where s.id = story_id and s.user_id = (select auth.uid())
));

drop policy if exists texra_story_views_select_related on public.texra_story_views;
create policy texra_story_views_select_related on public.texra_story_views
for select to authenticated
using (
  viewer_id = (select auth.uid())
  or exists (
    select 1 from public.texra_stories s
    where s.id = story_id and s.user_id = (select auth.uid())
  )
);

drop policy if exists texra_story_views_insert_viewer on public.texra_story_views;
create policy texra_story_views_insert_viewer on public.texra_story_views
for insert to authenticated
with check (
  viewer_id = (select auth.uid())
  and exists (
    select 1 from public.texra_stories s
    where s.id = story_id
      and s.user_id <> (select auth.uid())
      and s.expires_at > now()
      and private.texra_can_view_story(s.user_id, s.audience)
  )
);

drop policy if exists texra_story_media_upload_own on storage.objects;
create policy texra_story_media_upload_own on storage.objects
for insert to authenticated
with check (
  bucket_id = 'texra-private-media'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] = 'stories'
);

drop policy if exists texra_story_media_read_visible on storage.objects;
create policy texra_story_media_read_visible on storage.objects
for select to authenticated
using (
  bucket_id = 'texra-private-media'
  and exists (
    select 1 from public.texra_stories s
    where s.media_path = objects.name
      and s.expires_at > now()
      and private.texra_can_view_story(s.user_id, s.audience)
  )
);
