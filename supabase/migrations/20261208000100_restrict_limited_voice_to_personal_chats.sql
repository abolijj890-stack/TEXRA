-- Enforce that expiring and one-time voice messages are private-chat only.
-- Applied to the Supabase database on 2026-12-08.

create or replace function private.texra_restrict_limited_voice_to_personal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversation_type text;
begin
  if new.voice_once or new.voice_expiry_seconds is not null then
    if new.message_type <> 'audio' then
      raise exception 'LIMITED_VOICE_REQUIRES_AUDIO';
    end if;

    select c.conversation_type
      into v_conversation_type
      from public.conversations c
     where c.id = new.conversation_id;

    if v_conversation_type is distinct from 'personal' then
      raise exception 'LIMITED_VOICE_PRIVATE_CHATS_ONLY';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.texra_restrict_limited_voice_to_personal() from public, anon, authenticated;

drop trigger if exists texra_restrict_limited_voice_to_personal on public.messages;

create trigger texra_restrict_limited_voice_to_personal
before insert or update of conversation_id, message_type, voice_once, voice_expiry_seconds
on public.messages
for each row
execute function private.texra_restrict_limited_voice_to_personal();
