import { DocumentVerificationService } from './document-verification.service';

describe('DocumentVerificationService', () => {
  function create(embedded: { verdict: string; signatures: unknown[] }) {
    const registry = { findByContentSha256: jest.fn(async () => []), verifyFromBuffer: jest.fn(() => false) };
    const pdfVerification = { verify: jest.fn(async () => embedded) };
    const service = new DocumentVerificationService(registry as never, pdfVerification as never);

    return { service, pdfVerification };
  }

  it('checks embedded signatures of every upload, whatever its first bytes claim', async () => {
    const { service, pdfVerification } = create({ verdict: 'invalid', signatures: [] });
    const content = Buffer.from('not a pdf header /ByteRange [0 1 2 3]');

    await expect(service.verifyUpload(content)).resolves.toMatchObject({ verdict: 'invalid' });
    expect(pdfVerification.verify).toHaveBeenCalledWith(content, expect.any(String));
  });

  it('reports unknown content without signatures or registry match', async () => {
    const { service } = create({ verdict: 'unsigned', signatures: [] });

    await expect(service.verifyUpload(Buffer.from('plain text'))).resolves.toMatchObject({
      verdict: 'unknown',
      signatures: [],
    });
  });
});
