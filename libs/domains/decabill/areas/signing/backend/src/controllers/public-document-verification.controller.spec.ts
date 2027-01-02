import { BadRequestException } from '@nestjs/common';

import { PublicDocumentVerificationController } from './public-document-verification.controller';

describe('PublicDocumentVerificationController', () => {
  const verification = { verifyUpload: jest.fn(), lookupDocumentId: jest.fn() };
  const controller = new PublicDocumentVerificationController(verification as never);

  beforeEach(() => jest.clearAllMocks());

  it('checks an uploaded document', async () => {
    const buffer = Buffer.from('pdf');

    verification.verifyUpload.mockResolvedValue({ verdict: 'unknown', signatures: [] });

    await expect(controller.verify({ buffer, size: 3 })).resolves.toEqual({ verdict: 'unknown', signatures: [] });
    expect(verification.verifyUpload).toHaveBeenCalledWith(buffer, 3);
  });

  it('leaves a missing file to the service', async () => {
    await controller.verify();

    expect(verification.verifyUpload).toHaveBeenCalledWith(undefined, undefined);
  });

  it.each(['abcdef1', ' ABCDEF1 ', 'a'.repeat(40), undefined])('looks up the document id %s', async (documentId) => {
    await controller.lookup(documentId);

    expect(verification.lookupDocumentId).toHaveBeenCalledWith(documentId);
  });

  it.each(['', 'abc', 'ghijklm', 'a'.repeat(39)])('rejects the document id "%s"', async (documentId) => {
    await expect(controller.lookup(documentId)).rejects.toThrow(BadRequestException);
    expect(verification.lookupDocumentId).not.toHaveBeenCalled();
  });

  it('allows ten requests per minute', () => {
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', PublicDocumentVerificationController)).toBe(10);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', PublicDocumentVerificationController)).toBe(60_000);
  });
});
