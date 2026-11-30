/**
 * Conversation service using the existing Supabase schema and RPC contracts.
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 */
export function createConversationsService(client) {
  if (!client) throw new TypeError("A Supabase client is required");

  return {
    async listMemberships(userId) {
      const { data, error } = await client
        .from("conversation_members")
        .select("conversation_id,last_read_at")
        .eq("user_id", userId);
      if (error) throw error;
      return data || [];
    },

    async createGroupOrChannel({
      memberIds = [],
      title,
      type,
      description = null,
      avatarUrl = null,
      isPublic = false,
      username = null
    }) {
      const { data, error } = await client.rpc("texra_create_conversation_v2", {
        p_member_ids: memberIds,
        p_title: title,
        p_type: type,
        p_description: description,
        p_avatar_url: avatarUrl,
        p_is_public: isPublic,
        p_username: username
      });
      if (error) throw error;
      return data;
    },

    async markRead(conversationId) {
      const { error } = await client.rpc("texra_mark_conversation_read", {
        p_conversation_id: conversationId
      });
      if (error) throw error;
    },

    async deleteConversation(conversationId, forEveryone = false) {
      const { error } = await client.rpc("texra_delete_conversation", {
        p_conversation_id: conversationId,
        p_for_everyone: forEveryone
      });
      if (error) throw error;
    }
  };
}
