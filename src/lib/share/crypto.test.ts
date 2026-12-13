// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  decodeInlineSharePayload,
  decryptSharePayload,
  encodeInlineSharePayload,
  encryptSharePayload,
  INLINE_SHARE_MAX_ENCODED_LENGTH,
  OCSHARE_HEADER,
} from '@/lib/share/crypto'
import type { SharePayload } from '@/lib/share/types'

function makeSamplePayload(extraText = ''): SharePayload {
  return {
    app: 'openCard',
    kind: 'share',
    version: 1,
    createdAt: 1_700_000_000_000,
    rootRemId: 'doc-1',
    rootType: 'document',
    title: 'Cell Biology',
    rems: [
      {
        id: 'doc-1',
        parentId: null,
        orderKey: 'a0',
        type: 'document',
        content: 'Cell Biology',
        portalTargetId: null,
        collapsed: false,
        tags: ['bio'],
      },
      {
        id: 'b-1',
        parentId: 'doc-1',
        orderKey: 'a0',
        type: 'bullet',
        content: `Mitochondria :: Powerhouse of the cell ${extraText}`,
        portalTargetId: null,
        collapsed: false,
        tags: [],
      },
    ],
    cards: [
      {
        id: 'c-1',
        remId: 'b-1',
        cardType: 'basic',
        direction: 'forward',
        clozeIndex: null,
        prompt: 'Mitochondria',
        answer: 'Powerhouse of the cell',
        stableKey: 'basic:forward',
      },
    ],
  }
}

describe('share crypto & inline codec', () => {
  it('round-trips inline compressed payloads and flags payloads exceeding the inline cap', () => {
    const small = makeSamplePayload()
    const encoded = encodeInlineSharePayload(small)
    expect(encoded.fitsLimit).toBe(true)
    expect(encoded.encodedLength).toBeLessThanOrEqual(
      INLINE_SHARE_MAX_ENCODED_LENGTH,
    )
    expect(decodeInlineSharePayload(encoded.encoded)).toEqual(small)

    // Incompressible pseudo-random string larger than inline URL cap
    let big = ''
    let seed = 1337
    for (let i = 0; i < 16_000; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      big += String.fromCharCode(33 + (seed % 90))
    }
    const largeEncoded = encodeInlineSharePayload(makeSamplePayload(big))
    expect(largeEncoded.fitsLimit).toBe(false)
    expect(largeEncoded.encodedLength).toBeGreaterThan(
      INLINE_SHARE_MAX_ENCODED_LENGTH,
    )
  })

  it('encrypts and decrypts SharePayload with AES-256-GCM and fresh random IVs', async () => {
    const payload = makeSamplePayload()
    const enc1 = await encryptSharePayload(payload)
    const enc2 = await encryptSharePayload(payload)

    expect(enc1.bytes.slice(0, OCSHARE_HEADER.length)).toEqual(OCSHARE_HEADER)
    expect(enc1.keyBase64Url).not.toBe(enc2.keyBase64Url)

    const decrypted = await decryptSharePayload(enc1.bytes, enc1.keyBase64Url)
    expect(decrypted).toEqual(payload)
  })

  it('rejects wrong key, tampered ciphertext, and invalid headers', async () => {
    const payload = makeSamplePayload()
    const enc1 = await encryptSharePayload(payload)
    const enc2 = await encryptSharePayload(payload)

    await expect(
      decryptSharePayload(enc1.bytes, enc2.keyBase64Url),
    ).rejects.toThrow('Decryption failed')

    const tampered = new Uint8Array(enc1.bytes)
    tampered[tampered.length - 1] ^= 0xff
    await expect(
      decryptSharePayload(tampered, enc1.keyBase64Url),
    ).rejects.toThrow('Decryption failed')

    const badHeader = new Uint8Array(enc1.bytes)
    badHeader[0] = 0x00
    await expect(
      decryptSharePayload(badHeader, enc1.keyBase64Url),
    ).rejects.toThrow('not a valid v1 encrypted openCard share')
  })
})
