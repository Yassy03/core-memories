import { claudeText } from "@/lib/ai";
import workflow from './workflow.json'

export const maxDuration = 60

function wrapPrompt(sceneDescription) {
  const prefix = "m8vic2 style, amateur photography, harsh direct flash, low resolution";
  const suffix = "harsh direct flash, 2000s aesthetic, date stamp in the corner, low quality digital photo, motion blur, red-eye effect, overexposed skin, atmospheric noise";
  return `${prefix}, ${sceneDescription}, ${suffix}`;
}

function buildWorkflow(finalPrompt) {
  const wf = JSON.parse(JSON.stringify(workflow))
  wf["8"].inputs.text = finalPrompt
  return wf
}

const SCENE_SYSTEM = `You are a prompt generator for an image model, your job is to interpret a subjective memory into a scene.
    Describe the scene the picture taker would be looking at if an image was taken at the place this memory took place. Describe it in simple terms.
    No flowery language, just the things you would see and where you would see them. Do not include the person having the memory in the description, just the scene.
    No first person. Keep it very short and simple.`

export async function POST(request) {
  try {
    const { memory } = await request.json();
    if (!memory || typeof memory !== 'string' || !memory.trim()) {
      return Response.json({ error: "Missing memory" }, { status: 400 });
    }

    const raw = await claudeText(SCENE_SYSTEM, memory, 200);
    const sceneDescription = raw
      .trim()
      .replace(/\n/g, ', ')
      .replace(/\s+/g, ' ')

    const finalPrompt = wrapPrompt(sceneDescription);

    if (!process.env.COMFYUI_HOST) {
      return Response.json({ error: "COMFYUI_HOST not set" }, { status: 500 });
    }

    const host = process.env.COMFYUI_HOST.replace(/\/+$/, '');
    const modalRes = await fetch(`${host}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildWorkflow(finalPrompt)),
    });

    if (!modalRes.ok) {
      const detail = await modalRes.text().catch(() => '');
      console.error('[generate] Modal error', modalRes.status, detail.slice(0, 500));
      return Response.json({ error: "Failed to start generation", detail: `Modal ${modalRes.status}` }, { status: 502 });
    }

    const { job_id } = await modalRes.json();
    return Response.json({ job_id, sceneDescription });
  } catch (e) {
    console.error('[generate] ERROR:', e);
    return Response.json({ error: e instanceof Error ? e.message : 'Generation failed' }, { status: 500 });
  }
}
