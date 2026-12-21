import { getSupabase } from '@/lib/supabase'

// Always hit Supabase fresh — albums grow over time, we never want a stale build-time snapshot.
export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET() {
  let supabase
  try { supabase = getSupabase() } catch (e) {
    return Response.json({ error: e.message }, { status: 500 })
  }
  const { data, error } = await supabase
    .from('Albums')
    .select('id, user_name, birth_year, memory_text, interpretation_text, response_text, scene_description, tint_color, image_url')
    .order('created_at', { ascending: false })

  if (error) {
    return Response.json({ error: error.message }, { status: 500 })
  }

  return Response.json({ albums: data })
}