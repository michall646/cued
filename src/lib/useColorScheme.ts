import { useEffect, useState } from 'react'

export type ColorScheme = 'light' | 'dark'

export function readDocumentColorScheme(): ColorScheme {
  if (typeof document === 'undefined') return 'light'
  const root = document.documentElement
  if (
    root.classList.contains('dark') ||
    root.getAttribute('data-theme-scheme') === 'dark'
  ) {
    return 'dark'
  }
  return 'light'
}

export function useColorScheme(): ColorScheme {
  const [scheme, setScheme] = useState<ColorScheme>(readDocumentColorScheme)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    const sync = () => {
      const next = readDocumentColorScheme()
      setScheme((prev) => (prev === next ? prev : next))
    }
    sync()

    if (typeof MutationObserver === 'undefined') return
    const observer = new MutationObserver(sync)
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['class', 'data-theme-scheme'],
    })
    return () => observer.disconnect()
  }, [])

  return scheme
}
