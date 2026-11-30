/**
 * TEXRA profile service. Authorization remains enforced by database RLS.
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 */
export function createProfilesService(client) {
  if (!client) throw new TypeError("A Supabase client is required");

  const publicFields =
    "user_id,username,display_name,bio,avatar_url,avatar_background_url,music_url,music_name,first_name,last_name,birth_date,channel_name,channel_members,channel_last_post";

  return {
    async getByUserId(userId) {
      const { data, error } = await client
        .from("texra_profiles")
        .select(publicFields)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },

    async updateOwnProfile(userId, patch) {
      const { data, error } = await client
        .from("texra_profiles")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("user_id", userId)
        .select(publicFields)
        .single();
      if (error) throw error;
      return data;
    }
  };
}
