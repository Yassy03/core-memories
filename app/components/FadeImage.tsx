'use client'

import { useEffect, useRef, useState } from 'react'

type Props = React.ImgHTMLAttributes<HTMLImageElement> & { fadeMs?: number }

/**
 * An <img> that fades in once the picture has actually arrived, instead of popping
 * onto the page. Used for every photo in the project: album pages, backdrops and the
 * generated image. Keeps any opacity set in `style` as the fully-faded-in value.
 */
export function FadeImage({ fadeMs = 900, style, onLoad, ...rest }: Props) {
  const ref = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState(false)

  // A picture already in the browser's cache can finish loading before React attaches
  // its onLoad handler, which would otherwise leave it invisible forever.
  useEffect(() => {
    const img = ref.current
    if (img && img.complete && img.naturalWidth > 0) setLoaded(true)
  }, [rest.src])

  const full = style?.opacity ?? 1

  return (
    <img
      ref={ref}
      {...rest}
      onLoad={e => { setLoaded(true); onLoad?.(e) }}
      style={{
        ...style,
        opacity: loaded ? full : 0,
        transition: `opacity ${fadeMs}ms ease`,
      }}
    />
  )
}
