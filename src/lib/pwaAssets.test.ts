/// <reference types="node" />
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

function readPngHeader(relativePath: string): {
  width: number
  height: number
  colorType: number
  signatureMatches: boolean
} {
  const bytes = readFileSync(path.join(ROOT_DIR, relativePath))
  const signatureMatches = bytes.subarray(0, 8).equals(PNG_SIGNATURE)
  const chunkType = bytes.subarray(12, 16).toString('ascii')
  expect(chunkType).toBe('IHDR')
  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  const colorType = bytes.readUInt8(25)
  return { width, height, colorType, signatureMatches }
}

describe('PWA static assets and metadata', () => {
  it('provides valid PNG icons at required sizes including padded maskable, monochrome, and Apple touch icon', () => {
    const expected: Array<[string, number, number, number?]> = [
      ['public/pwa-192x192.png', 192, 192],
      ['public/pwa-512x512.png', 512, 512],
      ['public/pwa-maskable-512x512.png', 512, 512],
      ['public/pwa-monochrome-192x192.png', 192, 192, 6],
      ['public/pwa-monochrome-512x512.png', 512, 512, 6],
      ['public/apple-touch-icon.png', 180, 180],
    ]

    for (const [relPath, w, h, expectedColorType] of expected) {
      const header = readPngHeader(relPath)
      expect(header.signatureMatches).toBe(true)
      expect(header.width).toBe(w)
      expect(header.height).toBe(h)
      if (expectedColorType !== undefined) {
        expect(header.colorType).toBe(expectedColorType)
      }
    }
  })

  it('provides a transparent monochrome SVG and registers monochrome icons in the VitePWA manifest', () => {
    const svg = readFileSync(path.join(ROOT_DIR, 'public/pwa-monochrome.svg'), 'utf8')
    expect(svg).not.toContain('<rect width="64"')
    expect(svg).toContain('#ffffff')

    const viteConfig = readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf8')
    expect(viteConfig).toMatch(/src:\s*'pwa-monochrome-192x192\.png'[\s\S]*?purpose:\s*'monochrome'/)
    expect(viteConfig).toMatch(/src:\s*'pwa-monochrome-512x512\.png'[\s\S]*?purpose:\s*'monochrome'/)
    expect(viteConfig).toMatch(/src:\s*'pwa-monochrome\.svg'[\s\S]*?purpose:\s*'monochrome'/)
  })

  it('declares iOS web-app tags, description, Open Graph, and Twitter Card metadata in index.html', () => {
    const html = readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8').replaceAll('\r\n', '\n')
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />')
    expect(html).toContain('<link rel="icon" type="image/png" sizes="192x192" href="/pwa-192x192.png" />')
    expect(html).toContain('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />')
    expect(html).toContain('interactive-widget=resizes-content')
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />')
    expect(html).toContain('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />')
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="openCard" />')
    expect(html).toContain('<meta\n      name="description"')
    expect(html).toContain('property="og:type" content="website"')
    expect(html).toContain('property="og:title"')
    expect(html).toContain('property="og:description"')
    expect(html).toContain('property="og:image" content="/pwa-512x512.png"')
    expect(html).toContain('name="twitter:card" content="summary"')
    expect(html).toContain('name="twitter:image" content="/pwa-512x512.png"')
  })
})
