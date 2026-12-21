// Called when a visitor opens the album page. Asks Modal to switch the GPU on and load
// the models now, so they are ready by the time the visitor has typed their memory.
// Always answers 200: warming is a best-effort head start, never a reason to show an error.
import { buildWarmupWorkflow, comfyHost } from '@/lib/comfy'

export const maxDuration = 30

export async function POST() {
  try {
    const res = await fetch(`${comfyHost()}/warm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildWarmupWorkflow()),
      signal: AbortSignal.timeout(25000),
    })
    return Response.json({ warming: res.ok })
  } catch (e) {
    console.error('[warm] failed:', e instanceof Error ? e.message : e)
    return Response.json({ warming: false })
  }
}
