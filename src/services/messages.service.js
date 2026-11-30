/**
 * Message service using the current messages table and TEXRA RPC functions.
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 */
export function createMessagesService(client) {
  if (!client) throw new TypeError("A Supabase client is required");

  return {
    async list(conversationId, limit = 500) {
      const { data, error } = await client
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) throw error;
      return data || [];
    },

    async sendText({ conversationId, senderId, body, replyTo = null }) {
      const text = String(body || "").trim();
      if (!text) throw new TypeError("Message body is required");

      const payload = {
        conversation_id: conversationId,
        sender_id: senderId,
        body: text
      };
      if (replyTo) payload.reply_to = replyTo;

      const { data, error } = await client
        .from("messages")
        .insert(payload)
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },

    async edit(messageId, newBody) {
      const { error } = await client.rpc("texra_edit_message", {
        p_message_id: messageId,
        p_new_body: String(newBody || "").trim()
      });
      if (error) throw error;
    },

    async delete(messageId, forEveryone = false) {
      const { error } = await client.rpc("texra_delete_message", {
        p_message_id: messageId,
        p_for_everyone: forEveryone
      });
      if (error) throw error;
    },

    async pin(messageId, forEveryone = false, pinned = true) {
      const { error } = await client.rpc("texra_pin_message", {
        p_message_id: messageId,
        p_for_everyone: forEveryone,
        p_pinned: pinned
      });
      if (error) throw error;
    },

    async react(messageId, userId, reaction) {
      const { error } = await client
        .from("texra_message_reactions")
        .upsert(
          { message_id: messageId, user_id: userId, reaction },
          { onConflict: "message_id,user_id,reaction" }
        );
      if (error) throw error;
    }
  };
}
