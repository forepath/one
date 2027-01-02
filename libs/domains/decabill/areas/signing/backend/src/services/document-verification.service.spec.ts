import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import { DocumentVerificationService } from './document-verification.service';

describe('DocumentVerificationService', () => {
  const file = {
    shas: { short: 'abcdef1', long: 'abcdef1'.padEnd(40, '0') },
    contentSha256: 'x',
    signed: true,
    createdAt: new Date('2026-01-02T03:04:05Z'),
  };

  function create(embedded: { verdict: string; signatures: unknown[] }, rows: unknown[] = []) {
    const files = {
      checkAuthenticity: jest.fn(async () => ({ contentSha256: 'hash', file: rows[0] ?? null })),
      listByDocumentId: jest.fn(async () => rows),
    };
    const pdfVerification = { verify: jest.fn(async () => embedded) };
    const service = new DocumentVerificationService(files as never, pdfVerification as never);

    return { service, pdfVerification, files };
  }

  const unsigned = { verdict: 'unsigned', signatures: [] };
  const inTenant = <T>(run: () => Promise<T>) => runWithTenantId('acme', run);

  it('checks embedded signatures of every upload, whatever its first bytes claim', async () => {
    const { service, pdfVerification } = create({ verdict: 'invalid', signatures: [] });
    const content = Buffer.from('not a pdf header /ByteRange [0 1 2 3]');

    await expect(service.verifyUpload(content)).resolves.toMatchObject({ verdict: 'invalid' });
    expect(pdfVerification.verify).toHaveBeenCalledWith(content, expect.any(String));
  });

  it('reports unknown content without signatures or registry match', async () => {
    const { service } = create(unsigned);

    await expect(service.verifyUpload(Buffer.from('plain text'))).resolves.toMatchObject({
      verdict: 'unknown',
      signatures: [],
    });
  });

  it('confirms a registered file of the tenant', async () => {
    const { service, files } = create(unsigned, [file]);
    const content = Buffer.from('a');

    await expect(inTenant(() => service.verifyUpload(content))).resolves.toEqual({
      verdict: 'authentic',
      contentSha256: 'hash',
      documentId: 'abcdef1',
      registeredAt: '2026-01-02T03:04:05.000Z',
      signatures: [],
    });
    expect(files.checkAuthenticity).toHaveBeenCalledWith('acme', content);
  });

  it('shows the signatures of the file and prefers a change over the register', async () => {
    const signingTime = new Date('2026-02-01T00:00:00Z');
    const { service } = create(
      {
        verdict: 'modified',
        signatures: [
          { valid: true, keyKind: 'signer', signerName: 'Jane', signingTime, reason: 'Approval', location: 'Berlin' },
          { valid: false },
        ],
      },
      [file],
    );

    await expect(inTenant(() => service.verifyUpload(Buffer.from('a')))).resolves.toMatchObject({
      verdict: 'modified',
      signatures: [
        {
          valid: true,
          kind: 'signer',
          signerName: 'Jane',
          signingTime: '2026-02-01T00:00:00.000Z',
          reason: 'Approval',
          location: 'Berlin',
        },
        { valid: false },
      ],
    });
  });

  it('accepts a valid signature without an entry in the register', async () => {
    await expect(
      create({ verdict: 'valid', signatures: [] }).service.verifyUpload(Buffer.from('a')),
    ).resolves.toMatchObject({ verdict: 'authentic' });
  });

  it('rejects missing and too large files', async () => {
    const { service } = create(unsigned);

    await expect(service.verifyUpload(undefined)).rejects.toThrow(BadRequestException);
    await expect(service.verifyUpload(Buffer.from('a'), 15 * 1024 * 1024 + 1)).rejects.toThrow(
      PayloadTooLargeException,
    );
  });

  it('confirms a document id of the tenant', async () => {
    await expect(inTenant(() => create(unsigned, [file]).service.lookupDocumentId('abcdef1'))).resolves.toEqual({
      found: true,
      documentId: 'abcdef1',
      registeredAt: '2026-01-02T03:04:05.000Z',
      signed: true,
    });
  });

  it.each([
    ['ambiguous', [file, file]],
    ['only reserved', [{ ...file, contentSha256: null }]],
    ['unknown', []],
  ])('does not find a document id that is %s', async (_, rows) => {
    await expect(inTenant(() => create(unsigned, rows).service.lookupDocumentId('abcdef1'))).resolves.toEqual({
      found: false,
    });
  });

  it('does not search without a document id', async () => {
    const { service, files } = create(unsigned, [file]);

    await expect(service.lookupDocumentId(undefined)).resolves.toEqual({ found: false });
    expect(files.listByDocumentId).not.toHaveBeenCalled();
  });
});
