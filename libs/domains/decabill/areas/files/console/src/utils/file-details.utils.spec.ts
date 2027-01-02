import { createTestFile } from '../testing/file-explorer.testing';

import { describeHashes, describeSignature } from './file-details.utils';

describe('details of a file', () => {
  it('lists the hashes', () => {
    const contentHashes = { md5: 'a', sha1: 'b', sha256: 'c', sha512: 'd' };

    expect(describeHashes(createTestFile('a.pdf', { contentHashes }))).toBe('MD5: a\nSHA-1: b\nSHA-256: c\nSHA-512: d');
    expect(describeHashes(createTestFile('a.pdf'))).toBe('Content hashes pending');
  });

  it('describes the signature', () => {
    const signature = { status: 'signed' as const, alg: 'HMAC-SHA256', tenantId: 'acme' };

    expect(describeSignature(createTestFile('a.pdf', { signature }))).toBe(
      'Status: signed\nAlg: HMAC-SHA256\nVersion: -\nTenant: acme\nSigned at: -\nSignature: -',
    );
    expect(describeSignature(createTestFile('a.pdf'))).toBe('Signature pending');
    expect(describeSignature(createTestFile('a.pdf', { signature: { status: 'pending' } }))).toBe('Signature pending');
  });
});
