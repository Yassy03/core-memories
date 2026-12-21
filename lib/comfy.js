// Builds the ComfyUI workflow that is sent to Modal.
import workflow from '@/app/api/generate/workflow.json'

const PROMPT_PREFIX = 'm8vic2 style, amateur photography, harsh direct flash, low resolution'
const PROMPT_SUFFIX = 'harsh direct flash, 2000s aesthetic, date stamp in the corner, low quality digital photo, motion blur, red-eye effect, overexposed skin, atmospheric noise'

// Optional look/speed overrides, set in Vercel. Leave unset to keep the original look.
//   GEN_CFG=1    → about 30% faster sampling, drops the "depth of field" negative prompt
//   GEN_STEPS=16 → fewer sampling steps
function numberFromEnv(name) {
  const n = Number(process.env[name])
  return Number.isFinite(n) && n > 0 ? n : null
}

export function comfyHost() {
  if (!process.env.COMFYUI_HOST) throw new Error('COMFYUI_HOST is not set in Vercel')
  return process.env.COMFYUI_HOST.replace(/\/+$/, '')
}

export function wrapPrompt(sceneDescription) {
  return `${PROMPT_PREFIX}, ${sceneDescription}, ${PROMPT_SUFFIX}`
}

export function buildWorkflow(finalPrompt) {
  const wf = JSON.parse(JSON.stringify(workflow))
  wf['8'].inputs.text = finalPrompt
  // A new seed every time. The saved workflow had one fixed seed, so the same memory
  // typed twice always came back as the identical picture.
  wf['6'].inputs.seed = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER)
  const cfg = numberFromEnv('GEN_CFG')
  const steps = numberFromEnv('GEN_STEPS')
  if (cfg) wf['6'].inputs.cfg = cfg
  if (steps) wf['6'].inputs.steps = Math.round(steps)
  return wf
}

// A tiny one-step version of the same workflow. It uses the same model loaders, so
// running it loads everything into GPU memory before the visitor's real request.
export function buildWarmupWorkflow() {
  const wf = JSON.parse(JSON.stringify(workflow))
  wf['8'].inputs.text = 'warm up'
  wf['6'].inputs.steps = 1
  wf['6'].inputs.seed = 1
  wf['10'].inputs.width = 256
  wf['10'].inputs.height = 192
  wf['5'].inputs.width = 256
  wf['5'].inputs.height = 192
  return wf
}
