import { createPrivateKey, createPublicKey, webcrypto } from 'node:crypto';

import { PUBLIC_KEY_HUB } from '../testing/interconnect.testing';

import { WireguardKeysUnsupportedError } from './wireguard-keys-unsupported-error.utils';
import {
  base64ToBytes,
  bytesToBase64,
  generateKeyPair,
  generatePresharedKey,
  isX25519Supported,
  resetX25519SupportCache,
  validateWireguardKey,
} from './wireguard-keys.utils';

/** PKCS#8 prefix of an X25519 private key (RFC 8410): the raw 32-byte key follows. */
const X25519_PKCS8_PREFIX = Uint8Array.from([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20,
]);

/** Public key `wg pubkey` derives from a base64 private key (Node's X25519, independent of the browser code). */
function derivePublicKey(privateKey: string): string {
  const der = new Uint8Array(X25519_PKCS8_PREFIX.length + 32);

  der.set(X25519_PKCS8_PREFIX);
  der.set(base64ToBytes(privateKey), X25519_PKCS8_PREFIX.length);

  const key = createPublicKey(createPrivateKey({ key: Buffer.from(der), format: 'der', type: 'pkcs8' }));
  const spki = key.export({ format: 'der', type: 'spki' });

  return Buffer.from(spki.subarray(spki.length - 32)).toString('base64');
}

describe('wireguard keys', () => {
  const originalCrypto = globalThis.crypto;

  function useCrypto(value: unknown): void {
    Object.defineProperty(globalThis, 'crypto', { value, configurable: true, writable: true });
    resetX25519SupportCache();
  }

  afterEach(() => useCrypto(originalCrypto));

  it('validates WireGuard keys (base64 of 32 bytes)', () => {
    expect(validateWireguardKey(PUBLIC_KEY_HUB)).toBe(true);
    expect(validateWireguardKey(` ${PUBLIC_KEY_HUB} `)).toBe(true);
    expect(validateWireguardKey('')).toBe(false);
    expect(validateWireguardKey(null)).toBe(false);
    expect(validateWireguardKey(PUBLIC_KEY_HUB.slice(0, 43))).toBe(false);
    // Last character before `=` must carry 4 bits only.
    expect(validateWireguardKey(`${PUBLIC_KEY_HUB.slice(0, 42)}F=`)).toBe(false);
    expect(validateWireguardKey('not a key at all, definitely not one ok?=')).toBe(false);
  });

  it('generates a key pair with the native X25519 (public = wg pubkey of the clamped private key)', async () => {
    useCrypto(webcrypto);

    await expect(isX25519Supported()).resolves.toBe(true);

    const pair = await generateKeyPair();
    const privateBytes = base64ToBytes(pair.privateKey);

    expect(validateWireguardKey(pair.publicKey)).toBe(true);
    expect(validateWireguardKey(pair.privateKey)).toBe(true);
    expect(privateBytes[0] & 7).toBe(0);
    expect(privateBytes[31] & 0x80).toBe(0);
    expect(privateBytes[31] & 0x40).toBe(0x40);
    expect(derivePublicKey(pair.privateKey)).toBe(pair.publicKey);
  });

  it('takes the last 32 bytes of the PKCS#8 export (mocked subtle)', async () => {
    const raw = new Uint8Array(32).fill(7);
    const pkcs8 = new Uint8Array(48).fill(1);

    pkcs8.set(new Uint8Array(32).fill(0xff), 16);
    useCrypto({
      subtle: {
        generateKey: jest.fn().mockResolvedValue({ publicKey: 'pub', privateKey: 'priv' }),
        exportKey: jest.fn((format: string) => Promise.resolve((format === 'raw' ? raw : pkcs8).buffer)),
      },
      getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto),
    });

    const pair = await generateKeyPair();
    const clamped = new Uint8Array(32).fill(0xff);

    clamped[0] = 0xf8;
    clamped[31] = 0x7f;

    expect(pair.publicKey).toBe(bytesToBase64(raw));
    expect(pair.privateKey).toBe(bytesToBase64(clamped));
  });

  it('reports browsers without X25519', async () => {
    useCrypto({ subtle: { generateKey: jest.fn().mockRejectedValue(new Error('NotSupportedError')) } });

    await expect(isX25519Supported()).resolves.toBe(false);
    await expect(generateKeyPair()).rejects.toBeInstanceOf(WireguardKeysUnsupportedError);

    useCrypto({});

    await expect(isX25519Supported()).resolves.toBe(false);
    await expect(generateKeyPair()).rejects.toBeInstanceOf(WireguardKeysUnsupportedError);
  });

  it('generates random pre-shared keys', () => {
    const first = generatePresharedKey();
    const second = generatePresharedKey();

    expect(validateWireguardKey(first)).toBe(true);
    expect(first).not.toBe(second);
  });
});
