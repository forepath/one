import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Logger } from '@nestjs/common';

import { createPdf, createSigningKeys } from '../testing/signing-keys.testing';
import { extractPdfSignatures } from '../utils/pdf-signature-reader.utils';

import { PlatformPdfSealService } from './platform-pdf-seal.service';

describe('PlatformPdfSealService', () => {
  const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  const { keys } = createSigningKeys();
  const service = new PlatformPdfSealService(keys);
  const getSealKey = jest.spyOn(keys, 'getPlatformSealKey');

  beforeEach(() => error.mockClear());
  afterAll(() => error.mockRestore());

  it('seals a PDF of the current tenant and names the document', async () => {
    const signingTime = new Date('2026-12-19T10:00:00Z');
    const sealed = await runWithTenantId('acme', async () =>
      service.sealOrThrow(await createPdf(), { documentId: 'abc1234', signingTime }),
    );
    const [signature] = extractPdfSignatures(sealed);

    expect(getSealKey).toHaveBeenLastCalledWith('acme');
    expect(signature).toMatchObject({
      name: 'Acme GmbH',
      reason: 'Document seal (Document ID abc1234)',
      coversWholeFile: true,
      signingTime,
    });
  });

  it('uses the given tenant and reason', async () => {
    const sealed = await service.sealOrThrow(await createPdf(), {
      tenantId: 't1',
      documentId: 'x',
      reason: 'Approval',
    });

    expect(getSealKey).toHaveBeenLastCalledWith('t1');
    expect(extractPdfSignatures(sealed)[0].reason).toBe('Approval');
  });

  it('falls back to a neutral name and reason', async () => {
    const neutral = new PlatformPdfSealService(createSigningKeys({ issuerName: null }).keys);
    const sealed = await neutral.seal(await createPdf(), { tenantId: 't1' });

    expect(extractPdfSignatures(sealed)[0]).toMatchObject({ name: 'Decabill', reason: 'Document seal' });
  });

  it('returns other content and PDFs that cannot be sealed unchanged', async () => {
    const text = Buffer.from('a;b');
    const broken = Buffer.from('%PDF-1.7 broken');

    await expect(service.seal(text)).resolves.toBe(text);
    expect(error).not.toHaveBeenCalled();

    await expect(service.seal(broken)).resolves.toBe(broken);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('archiving it unsealed'));
  });

  it('never stops a document because a key is missing', async () => {
    const pdf = await createPdf();

    getSealKey.mockRejectedValueOnce(new Error('boom'));

    await expect(service.seal(pdf, { tenantId: 't1' })).resolves.toBe(pdf);
    await expect(service.sealOrThrow(Buffer.from('%PDF-1.7 broken'), { tenantId: 't1' })).rejects.toThrow();
  });
});
