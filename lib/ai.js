// All AI text steps run on Claude, so the project needs one AI key: ANTHROPIC_API_KEY.
//   - interpretation (streamed)      → /api/interpret
//   - memory → scene description     → /api/generate
//   - image → labelled points        → /api/analyze-image
// Change the model for all of them with the CLAUDE_MODEL setting in Vercel.

import Anthropic from '@anthropic-ai/sdk'

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-4-5-20251001'

let client = null

export function getClaude() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not set in Vercel')
  }
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  return client
}

function textOf(message) {
  return message.content.filter(b => b.type === 'text').map(b => b.text).join('').trim()
}

/** Plain text in, text out. */
export async function claudeText(system, userText, maxTokens = 300) {
  const msg = await getClaude().messages.create({
    model: CLAUDE_MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: userText }],
  })
  return textOf(msg)
}

/** Base64 image + prompt in, text out. */
export async function claudeVision(system, imageBase64, mediaType, prompt, maxTokens = 600) {
  const msg = await getClaude().messages.create({
    model: CLAUDE_MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageBase64 } },
        { type: 'text', text: prompt },
      ],
    }],
  })
  return textOf(msg)
}
