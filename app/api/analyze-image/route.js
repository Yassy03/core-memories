import { claudeVision } from "@/lib/ai";

export const maxDuration = 30

const SYSTEM = `You analyze photographs and identify visual elements. Identify exactly 3-4 distinct objects, textures, or atmospheric details in the image. For each return:
- label: 1-2 word name
- description: 8-12 words, specific and evocative, describing exactly what you see
- point: [y, x] coordinates where both are integers between 0 and 1000 (0,0 = top-left corner, 1000,1000 = bottom-right corner). Place the point ON the element, not near it.

Return ONLY a valid JSON array. No markdown, no explanation, no code fences.
Example: [{"label":"wooden floor","description":"rough grain planks with scattered dust catching light","point":[820,340]}]`

export async function POST(request) {
  try {
    const { imageData } = await request.json();
    if (!imageData) return Response.json({ error: 'Missing imageData' }, { status: 400 });

    const raw = await claudeVision(SYSTEM, imageData, 'image/png',
      'Identify the key visual elements in this photograph.');

    const text = raw.trim()
      .replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    // Keep only the JSON array in case the model adds a sentence around it.
    const jsonText = text.slice(text.indexOf('['), text.lastIndexOf(']') + 1) || text;

    try {
      const objects = JSON.parse(jsonText);
      return Response.json({ objects: objects.slice(0, 4) });
    } catch {
      return Response.json({ error: 'Parse failed', raw: text }, { status: 500 });
    }
  } catch (e) {
    console.error('[analyze-image] ERROR:', e);
    return Response.json({ error: e instanceof Error ? e.message : 'Analysis failed' }, { status: 500 });
  }
}
