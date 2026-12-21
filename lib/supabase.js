// One shared Supabase client for every API route.
import { createClient } from '@supabase/supabase-js'

let client = null

export function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are not set in Vercel')
  }
  if (!client) client = createClient(url, key)
  return client
}
