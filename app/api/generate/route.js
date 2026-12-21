import { claudeText } from '@/lib/ai'
import { buildWorkflow, comfyHost, wrapPrompt } from '@/lib/comfy'

export const maxDuration = 60

// Original wording, unchanged: this text shapes the image prompt, so it stays as it was.
const SCENE_SYSTEM = `You are a prompt generator for an image model, your job is to interpret a subjective memory into a scene.
    Describe the scene the picture taker would be looking at if an image was taken at the place this memory took place. Describe it in simple terms.
    No flowery language, just the things you would see and where you would see them. Do not include the person having the memory in the description, just the scene.
    No first person. Keep it very short and simple.`

function tidy(text) {
  return text.trim().replace(/\n/g, ', ').replace(/\s+/g, ' ')
}

export async function POST(request) {
  try {
    const { memory } = await request.json()
    if (!memory || typeof memory !== 'string' || !memory.trim()) {
      return Response.json({ error: 'Missing memory' }, { status: 400 })
    }

    const host = comfyHost()
    const sceneDescription = tidy(await claudeText(SCENE_SYSTEM, memory, 300))
    if (!sceneDescription) {
      return Response.json({ error: 'Empty scene description' }, { status: 502 })
    }

    const modalRes = await fetch(`${host}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildWorkflow(wrapPrompt(sceneDescription))),
    })

    if (!modalRes.ok) {
      const detail = await modalRes.text().catch(() => '')
      console.error('[generate] Modal error', modalRes.status, detail.slice(0, 500))
      return Response.json({ error: 'Failed to start generation', detail: `Modal ${modalRes.status}` }, { status: 502 })
    }

    const { job_id } = await modalRes.json()
    if (!job_id) return Response.json({ error: 'Modal returned no job id' }, { status: 502 })
    return Response.json({ job_id, sceneDescription })
  } catch (e) {
    console.error('[generate] ERROR:', e)
    return Response.json({ error: e instanceof Error ? e.message : 'Generation failed' }, { status: 500 })
  }
}
