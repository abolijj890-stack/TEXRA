alter table public.conversations
  drop constraint if exists conversations_conversation_type_check;
alter table public.conversations
  add constraint conversations_conversation_type_check
  check (conversation_type = any (array['personal'::text,'group'::text,'channel'::text,'saved'::text]));

create unique index if not exists conversations_one_saved_per_user_uidx
  on public.conversations (created_by)
  where conversation_type = 'saved';

drop policy if exists "users can read own saved conversations" on public.conversations;
create policy "users can read own saved conversations"
on public.conversations for select to authenticated
using (conversation_type = 'saved' and created_by = (select auth.uid()));

drop policy if exists "users create own saved conversations" on public.conversations;
create policy "users create own saved conversations"
on public.conversations for insert to authenticated
with check (
  conversation_type = 'saved'
  and created_by = (select auth.uid())
  and title = 'پیام‌های ذخیره‌شده'
  and is_public = false
  and username is null
  and invite_code is null
);

drop policy if exists "users add themselves to own saved conversation" on public.conversation_members;
create policy "users add themselves to own saved conversation"
on public.conversation_members for insert to authenticated
with check (
  user_id = (select auth.uid())
  and role = 'owner'
  and exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and c.conversation_type = 'saved'
      and c.created_by = (select auth.uid())
  )
);

create or replace function public.texra_open_saved_conversation()
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('texra-saved:' || v_user::text, 0)
  );

  select c.id into v_id
  from public.conversations c
  where c.conversation_type = 'saved' and c.created_by = v_user
  limit 1;

  if v_id is null then
    v_id := pg_catalog.gen_random_uuid();
    insert into public.conversations (id,title,conversation_type,created_by)
    values (v_id,'پیام‌های ذخیره‌شده','saved',v_user);
  end if;

  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = v_id and cm.user_id = v_user
  ) then
    insert into public.conversation_members (conversation_id,user_id,role)
    values (v_id,v_user,'owner');
  end if;

  return v_id;
end;
$function$;

revoke all on function public.texra_open_saved_conversation() from public, anon;
grant execute on function public.texra_open_saved_conversation() to authenticated;
