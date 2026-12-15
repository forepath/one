import {
  createHash,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign as cryptoSign,
  timingSafeEqual,
  verify as cryptoVerify,
  X509Certificate,
  type KeyObject,
} from 'node:crypto';

import { NODE_AGENT_PROTOCOL_LABEL } from './constants';

const RAW_KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SIGNATURE_PATTERN = /^[A-Za-z0-9_-]{86}$/;
const FINGERPRINT_PATTERN = /^sha256:[0-9a-f]{64}$/;

/** Ed25519 key pair: public key as raw 32 bytes (base64url), private key as PKCS#8 PEM. */
export interface SigningKeyPair {
  publicKey: string;
  privateKeyPem: string;
}

/** X25519 key pair for one session: public key raw (base64url), private key kept as KeyObject in memory only. */
export interface EphemeralKeyPair {
  publicKey: string;
  privateKey: KeyObject;
}

export function isRawPublicKey(value: unknown): value is string {
  return typeof value === 'string' && RAW_KEY_PATTERN.test(value);
}

export function isSignature(value: unknown): value is string {
  return typeof value === 'string' && SIGNATURE_PATTERN.test(value);
}

export function isFingerprint(value: unknown): value is string {
  return typeof value === 'string' && FINGERPRINT_PATTERN.test(value);
}

/** Upper bound for a listener certificate (an Ed25519 self-signed certificate is well below 1 KiB). */
export const MAX_LISTENER_CERTIFICATE_CHARS = 8 * 1024;
const PEM_CERTIFICATE_PATTERN = /^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\r?\n?$/;

/** `sha256:<hex>` of a certificate's DER (same format as key fingerprints); null when it is no single PEM certificate. */
export function listenerCertificateFingerprint(certPem: unknown): string | null {
  if (typeof certPem !== 'string' || certPem.length > MAX_LISTENER_CERTIFICATE_CHARS) return null;

  if (!PEM_CERTIFICATE_PATTERN.test(certPem)) return null;

  try {
    return `sha256:${new X509Certificate(certPem).fingerprint256.replace(/:/g, '').toLowerCase()}`;
  } catch {
    return null;
  }
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Constant-time comparison of two strings of equal length (false for different lengths). */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }

  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return left.length === right.length && timingSafeEqual(left, right);
}

export function generateSigningKeyPair(): SigningKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');

  return {
    publicKey: exportRawPublicKey(publicKey),
    privateKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  };
}

/** Raw public key (base64url) of a PKCS#8 Ed25519 private key. */
export function publicKeyFromPrivatePem(privateKeyPem: string): string {
  return exportRawPublicKey(createPublicKey(createPrivateKey(privateKeyPem)));
}

/** `sha256:<hex>` of the raw public key bytes: pinned by agents, shown to admins. */
export function publicKeyFingerprint(rawPublicKey: string): string {
  if (!isRawPublicKey(rawPublicKey)) {
    throw new Error('Invalid public key');
  }

  return `sha256:${sha256Hex(Buffer.from(rawPublicKey, 'base64url'))}`;
}

/** Canonical bytes of a transcript: a JSON array that starts with the protocol label and the purpose. */
export function transcript(purpose: string, ...fields: Array<string | number>): Buffer {
  return Buffer.from(JSON.stringify([NODE_AGENT_PROTOCOL_LABEL, purpose, ...fields]), 'utf8');
}

export function signTranscript(privateKeyPem: string, message: Buffer): string {
  return cryptoSign(null, message, createPrivateKey(privateKeyPem)).toString('base64url');
}

/** False for malformed keys / signatures instead of throwing (callers answer all refusals alike). */
export function verifyTranscript(rawPublicKey: string, message: Buffer, signature: string): boolean {
  if (!isRawPublicKey(rawPublicKey) || !isSignature(signature)) {
    return false;
  }

  try {
    return cryptoVerify(
      null,
      message,
      importRawPublicKey(rawPublicKey, 'Ed25519'),
      Buffer.from(signature, 'base64url'),
    );
  } catch {
    return false;
  }
}

export function generateEphemeralKeyPair(): EphemeralKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('x25519');

  return { publicKey: exportRawPublicKey(publicKey), privateKey };
}

/** X25519 shared secret; throws for a malformed or low-order peer key. */
export function computeSharedSecret(privateKey: KeyObject, peerRawPublicKey: string): Buffer {
  if (!isRawPublicKey(peerRawPublicKey)) {
    throw new Error('Invalid ephemeral key');
  }

  const secret = diffieHellman({ privateKey, publicKey: importRawPublicKey(peerRawPublicKey, 'X25519') });

  if (secret.every((byte) => byte === 0)) {
    throw new Error('Invalid ephemeral key');
  }

  return secret;
}

export interface SessionKeys {
  /** Agent → server. */
  agentToServer: Buffer;
  /** Server → agent. */
  serverToAgent: Buffer;
}

/** HKDF-SHA256 over the shared secret, salted with the hash of the signed handshake transcript. */
export function deriveSessionKeys(sharedSecret: Buffer, handshakeTranscript: Buffer): SessionKeys {
  const salt = createHash('sha256').update(handshakeTranscript).digest();
  const okm = Buffer.from(hkdfSync('sha256', sharedSecret, salt, `${NODE_AGENT_PROTOCOL_LABEL}/session-keys`, 64));

  return { agentToServer: okm.subarray(0, 32), serverToAgent: okm.subarray(32, 64) };
}

function exportRawPublicKey(key: KeyObject): string {
  const jwk = key.export({ format: 'jwk' }) as { x?: string };

  if (!jwk.x) {
    throw new Error('Unsupported key');
  }

  return jwk.x;
}

function importRawPublicKey(rawPublicKey: string, crv: 'Ed25519' | 'X25519'): KeyObject {
  return createPublicKey({ key: { kty: 'OKP', crv, x: rawPublicKey }, format: 'jwk' });
}
