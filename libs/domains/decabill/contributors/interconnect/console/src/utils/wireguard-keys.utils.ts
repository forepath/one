import { WIREGUARD_KEY_PATTERN, X25519_BYTES } from '../constants/wireguard.constants';
import type { WireguardKeyPair } from '../types/interconnect-views.types';

import { WireguardKeysUnsupportedError } from './wireguard-keys-unsupported-error.utils';

function subtleCrypto(): SubtleCrypto | null {
  return globalThis.crypto?.subtle ?? null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';

  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);

  return bytes;
}

/** A WireGuard public / pre-shared key: base64 of exactly 32 bytes. */
export function validateWireguardKey(value: string | null | undefined): boolean {
  const key = (value ?? '').trim();

  if (!WIREGUARD_KEY_PATTERN.test(key)) return false;

  try {
    return base64ToBytes(key).length === X25519_BYTES;
  } catch {
    return false;
  }
}

let support: Promise<boolean> | null = null;

/** Whether the browser can generate X25519 keys (probed once). */
export function isX25519Supported(): Promise<boolean> {
  support ??= (async () => {
    const subtle = subtleCrypto();

    if (!subtle) return false;

    try {
      await subtle.generateKey({ name: 'X25519' } as KeyAlgorithm, true, ['deriveBits']);

      return true;
    } catch {
      return false;
    }
  })();

  return support;
}

/** Test hook: forget the probed support. */
export function resetX25519SupportCache(): void {
  support = null;
}

/**
 * New key pair: public key = raw export (32 bytes), private key = the last 32 bytes of the PKCS#8 export (clamped like
 * `wg genkey`; clamping does not change the public key). Throws `WireguardKeysUnsupportedError` without X25519.
 */
export async function generateKeyPair(): Promise<WireguardKeyPair> {
  const subtle = subtleCrypto();

  if (!subtle) throw new WireguardKeysUnsupportedError();

  let pair: CryptoKeyPair;

  try {
    pair = (await subtle.generateKey({ name: 'X25519' } as KeyAlgorithm, true, ['deriveBits'])) as CryptoKeyPair;
  } catch {
    throw new WireguardKeysUnsupportedError();
  }

  const publicRaw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const pkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey));

  if (publicRaw.length !== X25519_BYTES || pkcs8.length < X25519_BYTES) throw new WireguardKeysUnsupportedError();

  const privateRaw = pkcs8.slice(pkcs8.length - X25519_BYTES);

  privateRaw[0] &= 248;
  privateRaw[31] &= 127;
  privateRaw[31] |= 64;

  return { privateKey: bytesToBase64(privateRaw), publicKey: bytesToBase64(publicRaw) };
}

/** New pre-shared key (32 random bytes, like `wg genpsk`). */
export function generatePresharedKey(): string {
  const bytes = new Uint8Array(X25519_BYTES);

  globalThis.crypto.getRandomValues(bytes);

  return bytesToBase64(bytes);
}
