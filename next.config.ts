import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Hide the Next.js dev-mode "N" badge that appears in the corner during `next dev`.
  // Set this back to an object (or remove the line) to bring it back.
  devIndicators: false,
  images: {
    // Album photos live in Supabase public storage; allow the optimiser to shrink them
    // (see lib/img.ts). Stored photos never change, so cache the small versions for a month.
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' },
    ],
    qualities: [75],
    minimumCacheTTL: 2678400,
  },
}

export default nextConfig
