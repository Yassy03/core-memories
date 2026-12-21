// Shared text/vision helpers for the API routes.
//
// Gemini is tried first (model set by GEMINI_MODEL, default gemini-3.5-flash).
// If Gemini fails for any reason (retired model, bad key, quota), the same
// request is sent to Claude instead, so the generation pipeline keeps running.
//
// gemini-2.5-flash was shut down on 16 Oct 2026, which is what broke
// /api/generate and /api/analyze-image.

import { GoogleGenerativeAI } from '@google/generative-ai'
import Anthropic from '@anthropic-ai/sdk'

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash'
const CLAUDE_MODEL = process.env.CLAUDE_FALLBACK_MODEL || 'claude-haiku-4-5-20251001'

const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null
const anthropic = process.env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }) : null

async function viaGemini(systemInstruction, parts) {
  if (!genAI) throw new Error('GEMINI_API_KEY not set')
  const model = genAI.getGenerativeModel({ model: GEMINI_MODEL, systemInstruction })
  const result = await model.generateContent(parts)
  return result.response.text()
}

async function viaClaude(system, content) {
  if (!anthropic) throw new Error('ANTHROPIC_API_KEY not set')
  const msg = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 600,
    system,
    messages: [{ role: 'user', content }],
  })
  return msg.content.filter(b => b.type === 'text').map(b => b.text).join('')
}

async function withFallback(label, geminiCall, claudeCall) {
  try {
    return await geminiCall()
  } catch (geminiErr) {
    console.error(`[${label}] Gemini (${GEMINI_MODEL}) failed, falling back to Claude:`, geminiErr?.message || geminiErr)
    try {
      return await claudeCall()
    } catch (claudeErr) {
      console.error(`[${label}] Claude fallback failed:`, claudeErr?.message || claudeErr)
      throw new Error(`Both providers failed. Gemini: ${geminiErr?.message}. Claude: ${claudeErr?.message}`)
    }
  }
}

/** Plain text in, plain text out. */
export function generateText(label, systemInstruction, userText) {
  return withFallback(
    label,
    () => viaGemini(systemInstruction, userText),
    () => viaClaude(systemInstruction, userText),
  )
}

/** Image (base64) + prompt in, text out. */
export function analyzeImageText(label, systemInstruction, imageBase64, mimeType, prompt) {
  return withFallback(
    label,
    () => viaGemini(systemInstruction, [{ inlineData: { data: imageBase64, mimeType } }, prompt]),
    () => viaClaude(systemInstruction, [
      { type: 'image', source: { type: 'base64', media_type: mimeType, data: imageBase64 } },
      { type: 'text', text: prompt },
    ]),
  )
}
