import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';

/**
 * Index signatures: Ed25519 over the raw bytes of `index.yaml`, stored base64-encoded in `index.yaml.sig`. Trust
 * roots are the public keys configured for the repository (PEM, SPKI); keys shipped inside the repository are never
 * trusted by themselves.
 */

const PEM_BEGIN = '-----BEGIN PUBLIC KEY-----';
const PEM_END = '-----END PUBLIC KEY-----';
const MAX_KEYS = 16;

/** PEM public key blocks of a text, found with plain string search (no regular expression on configured input). */
function pemBlocks(text: string): string[] {
  const blocks: string[] = [];
  let from = 0;

  while (blocks.length < MAX_KEYS) {
    const start = text.indexOf(PEM_BEGIN, from);

    if (start < 0) break;

    const end = text.indexOf(PEM_END, start + PEM_BEGIN.length);

    if (end < 0) break;

    blocks.push(text.slice(start, end + PEM_END.length));
    from = end + PEM_END.length;
  }

  return blocks;
}

export interface TrustedKey {
  key: KeyObject;
  /** sha256 of the SPKI DER (hex). */
  fingerprint: string;
}

/** Parses the configured Ed25519 public keys (other key types and malformed blocks are refused). */
export function parseTrustedKeys(pem: string): { keys: TrustedKey[]; errors: string[] } {
  const keys: TrustedKey[] = [];
  const errors: string[] = [];

  for (const block of pemBlocks(pem)) {
    try {
      const key = createPublicKey(block);

      if (key.asymmetricKeyType !== 'ed25519') {
        errors.push(`unsupported key type ${key.asymmetricKeyType ?? 'unknown'} (Ed25519 only)`);
        continue;
      }

      const der = key.export({ type: 'spki', format: 'der' });

      keys.push({ key, fingerprint: createHash('sha256').update(der).digest('hex') });
    } catch {
      errors.push('a public key could not be read');
    }
  }

  return { keys, errors };
}

/** Fingerprint of the key that signed `data` (null when no trusted key matches). */
export function verifyIndexSignature(data: Buffer, signatureText: string, keys: readonly TrustedKey[]): string | null {
  const encoded = signatureText.trim();

  if (!/^[A-Za-z0-9+/=\s]{1,1024}$/.test(encoded)) return null;

  const signature = Buffer.from(encoded.replace(/\s+/g, ''), 'base64');

  if (signature.length !== 64) return null;

  for (const trusted of keys) {
    try {
      if (verify(null, data, trusted.key, signature)) return trusted.fingerprint;
    } catch {
      // try the next key
    }
  }

  return null;
}

export function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}
