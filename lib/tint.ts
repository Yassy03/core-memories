// The album tint used to travel between pages as a ?tint=%23AABBCC query string, which
// put a string of punctuation in every address. It now rides along in sessionStorage,
// so each page is a plain path like /explore or /library.
const KEY = 'cm-tint'

export function rememberTint(tint: string) {
  try { sessionStorage.setItem(KEY, tint) } catch { /* private mode: fall back to random */ }
}

export function recallTint(palette: string[]): string {
  try {
    const saved = sessionStorage.getItem(KEY)
    if (saved) return saved
  } catch { /* ignore */ }
  return palette[Math.floor(Math.random() * palette.length)]
}
