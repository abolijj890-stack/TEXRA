drop policy if exists texra_story_views_select_owner on public.texra_story_views;
create policy texra_story_views_select_related on public.texra_story_views
for select to authenticated
using (
  viewer_id = (select auth.uid())
  or exists (
    select 1 from public.texra_stories s
    where s.id = story_id and s.user_id = (select auth.uid())
  )
);
