import QRCode from 'qrcode';

import type { InterconnectExternalConfig } from '../interconnect.types';

/**
 * WireGuard keys of external devices, made in the browser with the native WebCrypto X25519 implementation: the private
 * key never leaves the browser (only the public key is sent), pre-shared keys are random 32 bytes (sent once, never
 * stored by Decabill). Keys are base64 of 32 bytes, like `wg genkey` / `wg pubkey` / `wg genpsk`.
 */

export interface WireguardKeyPair {
  privateKey: string;
  publicKey: string;
}

/** base64 of 32 bytes (44 characters, `=` padded; the last character before `=` carries only 4 bits). */
const WIREGUARD_KEY_PATTERN = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;
const X25519_BYTES = 32;

/** Raised when the browser has no X25519 in WebCrypto (the user can paste a public key instead). */
export class WireguardKeysUnsupportedError extends Error {
  constructor() {
    super('X25519 is not supported by this browser');
    this.name = 'WireguardKeysUnsupportedError';
  }
}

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

/** Placeholders of a template without the private / pre-shared key (the user fills them in locally). */
export const WIREGUARD_PRIVATE_KEY_PLACEHOLDER = '<your private key>';
export const WIREGUARD_PRESHARED_KEY_PLACEHOLDER = '<the pre-shared key>';

/** One config value on one line: server values never break out of their line. */
function line(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * wg-quick configuration of an external device. Without `privateKey` (or a `presharedKey` for links with one) the
 * matching lines carry placeholders: a template the user completes on the device.
 */
export function buildWireguardConfig(
  config: InterconnectExternalConfig,
  privateKey?: string | null,
  presharedKey?: string | null,
): string {
  const lines = [
    '[Interface]',
    `PrivateKey = ${privateKey && validateWireguardKey(privateKey) ? privateKey.trim() : WIREGUARD_PRIVATE_KEY_PLACEHOLDER}`,
    `Address = ${line(config.addresses.join(', '))}`,
    `MTU = ${Number.isFinite(config.mtu) ? Math.trunc(config.mtu) : 1420}`,
  ];

  for (const peer of config.peers) {
    lines.push('', '[Peer]', `PublicKey = ${line(peer.publicKey)}`);

    if (peer.pskEnabled) {
      lines.push(
        `PresharedKey = ${presharedKey && validateWireguardKey(presharedKey) ? presharedKey.trim() : WIREGUARD_PRESHARED_KEY_PLACEHOLDER}`,
      );
    }

    if (peer.endpoint) lines.push(`Endpoint = ${line(peer.endpoint)}`);

    lines.push(`AllowedIPs = ${line(peer.allowedIps.join(', '))}`);

    if (peer.keepalive > 0) lines.push(`PersistentKeepalive = ${Math.trunc(peer.keepalive)}`);
  }

  return `${lines.join('\n')}\n`;
}

/** File name of a device configuration (`<name>.conf`, wg-quick interface names allow [a-zA-Z0-9_=+.-], 15 chars). */
export function wireguardConfigFileName(name: string): string {
  const base = name
    .trim()
    .replace(/[^a-zA-Z0-9_=+.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 15);

  return `${base || 'decabill'}.conf`;
}

/** Saves the configuration as a file (local blob, nothing is uploaded). */
export function downloadWireguardConfig(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** QR code of the configuration (WireGuard mobile apps scan it), as a data URL. */
export async function wireguardConfigQr(text: string): Promise<string> {
  return await QRCode.toDataURL(text, { margin: 1, width: 280, errorCorrectionLevel: 'M' });
}
