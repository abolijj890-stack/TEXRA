# TEXRA Security and Reliability Audit

Audit date: 2026-11-30
Scope: GitHub main branch and connected Supabase project metadata/schema/advisors. This is a static/configuration audit, not a penetration test.

## Findings

### High priority — media privacy
The texra-media bucket is public. The current client uploads chat attachments to this bucket and stores getPublicUrl() URLs in messages. Anyone who obtains a URL may access the object without conversation membership. Separate public profile assets from private chat attachments, move chat media to a private bucket, and use short-lived signed URLs plus membership authorization before shipping private-media guarantees.

### High priority — allowed MIME types mismatch
The bucket allowlist currently contains image and audio MIME types, while the client attempts to upload video and arbitrary files as well. Video/document uploads may be rejected. Define a deliberate allowlist, validate file type and size in the client and storage policies, and test each supported media type.

### Medium priority — SECURITY DEFINER review
Supabase Security Advisor reports 13 callable SECURITY DEFINER RPC findings. The reviewed functions generally perform auth.uid() and membership/role checks, but this is not a substitute for a complete function-by-function review. Most functions set search_path to public; prefer an empty search_path with fully qualified object names where safe. Do not blindly revoke EXECUTE because the current client calls several RPCs directly.

### Medium priority — leaked password protection
Supabase Auth leaked-password protection is disabled. Enable it when supported by the chosen authentication policy.

### Medium priority — RLS performance
Performance Advisor reports 20 policies that may re-evaluate auth functions per row. Consider wrapping auth.uid() as (select auth.uid()) where semantics remain unchanged. Apply changes in small migrations and verify query plans and access behavior.

### Low priority — unused indexes
Advisor reports 14 indexes with no observed usage. Do not drop them automatically; some may support upcoming features or low-volume queries. Reassess after production traffic exists.

## Positive controls observed
- RLS is enabled on the 13 inspected public tables.
- The Realtime publication includes conversations, conversation_members, messages, and texra_message_reactions.
- Sensitive RPCs inspected contain explicit authentication and/or membership checks.
- The client uses a publishable Supabase key, not a service-role key.

## Verification still required
- Test RLS as anon, authenticated owner, ordinary member, and non-member.
- Inspect Storage object policies and test direct URL access.
- Verify email redirect configuration, SMTP delivery limits, and rate limits.
- Run browser-level tests for login, conversation creation, message delivery, delete modes, and media upload.
- Review all RPC bodies and grants before production security sign-off.
