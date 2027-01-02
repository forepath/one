import { generateKeyPairSync, sign } from 'node:crypto';

import { parseTrustedKeys, verifyIndexSignature } from './app-store-signature.utils';

describe('index signatures', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const other = generateKeyPairSync('ed25519');
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const data = Buffer.from('apiVersion: apps.decabill.io/v1\n');
  const signature = sign(null, data, privateKey).toString('base64');

  it('accepts an index signed with a configured key', () => {
    const { keys, errors } = parseTrustedKeys(`${pem}\n${other.publicKey.export({ type: 'spki', format: 'pem' })}`);

    expect(errors).toEqual([]);
    expect(keys).toHaveLength(2);
    expect(verifyIndexSignature(data, signature, keys)).toBe(keys[0]?.fingerprint);
  });

  it('refuses other keys, changed data and malformed signatures', () => {
    const { keys } = parseTrustedKeys(other.publicKey.export({ type: 'spki', format: 'pem' }).toString());
    const { keys: own } = parseTrustedKeys(pem);

    expect(verifyIndexSignature(data, signature, keys)).toBeNull();
    expect(verifyIndexSignature(Buffer.from('changed'), signature, own)).toBeNull();
    expect(verifyIndexSignature(data, 'not base64 !!', own)).toBeNull();
    expect(verifyIndexSignature(data, Buffer.alloc(10).toString('base64'), own)).toBeNull();
  });

  it('refuses non-Ed25519 keys', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' });
    const { keys, errors } = parseTrustedKeys(rsa.toString());

    expect(keys).toEqual([]);
    expect(errors[0]).toContain('Ed25519');
  });

  it('reads keys between other text and stays fast on repeated markers', () => {
    const { keys } = parseTrustedKeys(`# official\n${pem}\nnotes\n`);

    expect(keys).toHaveLength(1);

    const started = Date.now();
    const result = parseTrustedKeys('-----BEGIN PUBLIC KEY-----'.repeat(50_000));

    expect(result.keys).toEqual([]);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
