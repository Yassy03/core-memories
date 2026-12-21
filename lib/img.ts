// Smaller, faster versions of the stored album photos.
//
// The originals in Supabase are ~0.8 MB PNGs. Going through Next's image optimiser turns
// each one into a WebP of roughly a tenth of the size, cached at the edge. `width` must be
// one of the sizes Next allows (640, 828, 1080 are used here).
export function smallImage(url: string, width: 640 | 828 | 1080 = 828): string {
  if (!url || !/^https?:\/\//.test(url)) return url
  // Absolute address: some of the 3D components decide "is this a URL?" by checking for http.
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`
}
