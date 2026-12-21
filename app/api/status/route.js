export const maxDuration = 30

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const job_id = searchParams.get('job_id');

  if (!job_id) {
    return Response.json({ error: 'Missing job_id' }, { status: 400 });
  }

  if (!process.env.COMFYUI_HOST) {
    return Response.json({ status: 'error', error: 'COMFYUI_HOST not set' }, { status: 500 });
  }

  try {
    const host = process.env.COMFYUI_HOST.replace(/\/+$/, '');
    const modalRes = await fetch(`${host}/status/${encodeURIComponent(job_id)}`, { cache: 'no-store' });
    if (!modalRes.ok) {
      return Response.json({ status: 'error', error: `Modal status ${modalRes.status}` }, { status: 502 });
    }
    return Response.json(await modalRes.json());
  } catch (e) {
    // A dropped poll shouldn't kill the generation: report pending so the client polls again.
    console.error('[status] fetch failed:', e);
    return Response.json({ status: 'pending' });
  }
}

