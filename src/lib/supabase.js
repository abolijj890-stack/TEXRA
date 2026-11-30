import { createClient } from '@supabase/supabase-js';

// Existing TEXRA Supabase project. Keep the current auth storage key and flow
// unchanged until the end-to-end Magic Link migration has been verified.
const SUPABASE_URL = 'https://tmyjubzteykpthtrroef.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_7Q27_Dpb7msTgltOYh7BKQ_yQJyzKHB';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storageKey: 'texra-auth-v1',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'implicit',
  },
});
