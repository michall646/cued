import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate'
import { validateSharePayload } from '@/lib/share/bundle'
import type { SharePayload } from '@/lib/share/types'

export const INLINE_SHARE_MAX_ENCODED_LENGTH = 10_000
export const OCSHARE_HEADER = new Uint8Array([0x4f, 0x43, 0x53, 0x48, 0x01]) // "OCSH" + v1
const AES_GCM_IV_BYTES = 12
const AES_256_KEY_BYTES = 32
const AES_GCM_MIN_TAG_BYTES = 16

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(
    u8.byteOffset,
    u8.byteOffset + u8.byteLength,
  ) as ArrayBuffer
}

function getWebCrypto(): Crypto {
  const cryptoObj = globalThis.crypto
  if (!cryptoObj?.subtle || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error(
      'Web Crypto API is required for encrypted link sharing in this browser.',
    )
  }
  return cryptoObj
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = []
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)))
  }
  return btoa(chunks.join(''))
}

export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '')
  const binary = atob(clean)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

export function base64UrlToBytes(input: string): Uint8Array {
  const trimmed = input.trim()
  if (!trimmed || !/^[A-Za-z0-9_-]+$/.test(trimmed)) {
    throw new Error('Invalid encoded share token.')
  }
  const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/')
  const padLen = (4 - (normalized.length % 4)) % 4
  return base64ToBytes(normalized + '='.repeat(padLen))
}

export function encodeInlineSharePayload(payload: SharePayload): {
  encoded: string
  encodedLength: number
  compressedByteLength: number
  fitsLimit: boolean
} {
  const jsonBytes = strToU8(JSON.stringify(payload))
  const compressed = gzipSync(jsonBytes, { level: 9 })
  const encoded = bytesToBase64Url(compressed)
  return {
    encoded,
    encodedLength: encoded.length,
    compressedByteLength: compressed.byteLength,
    fitsLimit: encoded.length <= INLINE_SHARE_MAX_ENCODED_LENGTH,
  }
}

export function decodeInlineSharePayload(encoded: string): SharePayload {
  let compressed: Uint8Array
  try {
    compressed = base64UrlToBytes(encoded)
  } catch {
    throw new Error('This share link is malformed or truncated.')
  }

  let jsonText: string
  try {
    jsonText = strFromU8(gunzipSync(compressed))
  } catch {
    throw new Error('Could not decompress share link data (link may be truncated).')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('Share link payload contains invalid JSON.')
  }

  return validateSharePayload(parsed)
}

export async function encryptSharePayload(payload: SharePayload): Promise<{
  bytes: Uint8Array
  keyBase64Url: string
  compressedByteLength: number
}> {
  const cryptoObj = getWebCrypto()
  const jsonBytes = strToU8(JSON.stringify(payload))
  const compressed = gzipSync(jsonBytes, { level: 9 })

  const rawKey = cryptoObj.getRandomValues(new Uint8Array(AES_256_KEY_BYTES))
  const iv = cryptoObj.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES))

  const cryptoKey = await cryptoObj.subtle.importKey(
    'raw',
    toArrayBuffer(rawKey),
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  )

  const encryptedBuf = await cryptoObj.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(OCSHARE_HEADER),
    },
    cryptoKey,
    toArrayBuffer(compressed),
  )

  const ciphertext = new Uint8Array(encryptedBuf)
  const out = new Uint8Array(
    OCSHARE_HEADER.length + AES_GCM_IV_BYTES + ciphertext.length,
  )
  out.set(OCSHARE_HEADER, 0)
  out.set(iv, OCSHARE_HEADER.length)
  out.set(ciphertext, OCSHARE_HEADER.length + AES_GCM_IV_BYTES)

  return {
    bytes: out,
    keyBase64Url: bytesToBase64Url(rawKey),
    compressedByteLength: compressed.byteLength,
  }
}

export async function decryptSharePayload(
  bytes: Uint8Array,
  keyBase64Url: string,
): Promise<SharePayload> {
  const cryptoObj = getWebCrypto()

  if (
    bytes.length <
    OCSHARE_HEADER.length + AES_GCM_IV_BYTES + AES_GCM_MIN_TAG_BYTES
  ) {
    throw new Error('Encrypted share file is too small or corrupted.')
  }

  for (let i = 0; i < OCSHARE_HEADER.length; i++) {
    if (bytes[i] !== OCSHARE_HEADER[i]) {
      throw new Error('This file is not a valid v1 encrypted openCard share (.ocshare).')
    }
  }

  let rawKey: Uint8Array
  try {
    rawKey = base64UrlToBytes(keyBase64Url)
  } catch {
    throw new Error('The decryption key in this share link is invalid.')
  }

  if (rawKey.length !== AES_256_KEY_BYTES) {
    throw new Error('The decryption key in this share link has an invalid length.')
  }

  const iv = bytes.subarray(
    OCSHARE_HEADER.length,
    OCSHARE_HEADER.length + AES_GCM_IV_BYTES,
  )
  const ciphertext = bytes.subarray(OCSHARE_HEADER.length + AES_GCM_IV_BYTES)

  let plaintextBuf: ArrayBuffer
  try {
    const cryptoKey = await cryptoObj.subtle.importKey(
      'raw',
      toArrayBuffer(rawKey),
      { name: 'AES-GCM' },
      false,
      ['decrypt'],
    )
    plaintextBuf = await cryptoObj.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(OCSHARE_HEADER),
      },
      cryptoKey,
      toArrayBuffer(ciphertext),
    )
  } catch {
    throw new Error(
      'Decryption failed. The share key may be incorrect or the file was modified.',
    )
  }

  let jsonText: string
  try {
    jsonText = strFromU8(gunzipSync(new Uint8Array(plaintextBuf)))
  } catch {
    throw new Error('Decrypted share data could not be decompressed.')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('Decrypted share data contains invalid JSON.')
  }

  return validateSharePayload(parsed)
}
