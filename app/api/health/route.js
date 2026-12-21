// Open /api/health in a browser to check the deployment's setup.
// It shows which settings are present (never their values) and whether
// Claude, Supabase and Modal actually answer.
import { claudeText, CLAUDE_MODEL } from '@/lib/ai'
import { getSupabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function check(fn) {
  const t0 = Date.now()
  try {
    const detail = await fn()
    return { ok: true, ms: Date.now() - t0, ...(detail ? { detail } : {}) }
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, error: e instanceof Error ? e.message : String(e) }
  }
}

export async function GET() {
  const settings = {
    ANTHROPIC_API_KEY: Boolean(process.env.ANTHROPIC_API_KEY),
    NEXT_PUBLIC_SUPABASE_URL: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    COMFYUI_HOST: Boolean(process.env.COMFYUI_HOST),
  }

  const [claude, supabase, modal] = await Promise.all([
    check(async () => {
      const reply = await claudeText('Reply with the single word: ok', 'ping', 5)
      return `${CLAUDE_MODEL} replied "${reply}"`
    }),
    check(async () => {
      const { count, error } = await getSupabase()
        .from('Albums').select('id', { count: 'exact', head: true })
      if (error) throw new Error(error.message)
      return `${count} albums`
    }),
    check(async () => {
      if (!process.env.COMFYUI_HOST) throw new Error('COMFYUI_HOST is not set')
      const host = process.env.COMFYUI_HOST.replace(/\/+$/, '')
      const res = await fetch(`${host}/status/health-check`, { signal: AbortSignal.timeout(50000) })
      if (!res.ok) throw new Error(`Modal answered HTTP ${res.status}`)
      return 'Modal endpoint reachable'
    }),
  ])

  const ok = claude.ok && supabase.ok && modal.ok
  return Response.json({ ok, settings, claude, supabase, modal }, { status: ok ? 200 : 500 })
}
