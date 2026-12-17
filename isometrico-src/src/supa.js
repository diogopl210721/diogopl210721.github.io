import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://arffptuclrrzuzdrcmuc.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_XCY3BoeUR_jzDSRrtlibyg_Os7lIrVi';

export const supa = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, storageKey: 'dds-isometrico-auth' },
});
