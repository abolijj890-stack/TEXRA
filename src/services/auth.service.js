/**
 * Auth service extracted from the existing browser client.
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 */
export function createAuthService(client) {
  if (!client?.auth) throw new TypeError("A Supabase client is required");

  return {
    async sendEmailLink(email, redirectTo) {
      const normalizedEmail = String(email || "").trim().toLowerCase();
      if (!normalizedEmail) throw new TypeError("Email is required");

      const { error } = await client.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: redirectTo
        }
      });
      if (error) throw error;
    },

    async getSession() {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      return data.session;
    },

    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw error;
    },

    onAuthStateChange(callback) {
      return client.auth.onAuthStateChange(callback);
    }
  };
}
