import { PDFDocument } from 'pdf-lib';

import { createPdf, createSigningKeys } from '../testing/signing-keys.testing';
import type { SigningKeyMaterial } from '../types/signing-key.types';
import { createDetachedCmsSignature } from '../utils/cms-signature.utils';
import { appendPdfSignature } from '../utils/pdf-signature-writer.utils';
import { certificateFingerprint, createLeafCertificate, createRootCertificate } from '../utils/signing-crypto.utils';

import { PdfSignatureVerificationService } from './pdf-signature-verification.service';
import { PlatformPdfSealService } from './platform-pdf-seal.service';

describe('PdfSignatureVerificationService', () => {
  const keys = { listTrustedRoots: jest.fn(), findByFingerprint: jest.fn() };
  const service = new PdfSignatureVerificationService(keys as never);
  let root: SigningKeyMaterial;
  let leaf: SigningKeyMaterial;
  let signed: Buffer;

  beforeAll(async () => {
    const document = await PDFDocument.create();

    document.addPage();
    root = await createRootCertificate({ commonName: 'Root' }, 100);
    leaf = await createLeafCertificate({ commonName: 'Jane Doe' }, root, 50);
    signed = await appendPdfSignature(
      await document.save(),
      { fieldName: 'Signer-1', name: 'Jane Doe', reason: 'Approval', location: 'Berlin', signingTime: new Date() },
      (bytes) => createDetachedCmsSignature(bytes, leaf, [root.certificate]),
    );
  });

  beforeEach(() => {
    keys.listTrustedRoots.mockResolvedValue([root.certificate]);
    keys.findByFingerprint.mockResolvedValue({ kind: 'signer' });
  });

  it('reports a file without signatures', async () => {
    await expect(service.verify(Buffer.from('text'), 't1')).resolves.toEqual({ verdict: 'unsigned', signatures: [] });
  });

  it('accepts a signature with a key of the tenant', async () => {
    const result = await service.verify(signed, 't1');

    expect(result.verdict).toBe('valid');
    expect(result.signatures[0]).toMatchObject({
      valid: true,
      coversWholeFile: true,
      signerName: 'Jane Doe',
      reason: 'Approval',
      location: 'Berlin',
      keyKind: 'signer',
      certificateFingerprint: certificateFingerprint(leaf.certificate),
    });
    expect(keys.findByFingerprint).toHaveBeenLastCalledWith('t1', certificateFingerprint(leaf.certificate));
  });

  it('rejects a certificate of the tenant root that is not a known key', async () => {
    keys.findByFingerprint.mockResolvedValue(null);

    const result = await service.verify(signed, 't1');

    expect(result.verdict).toBe('invalid');
    expect(result.signatures[0].keyKind).toBeUndefined();
  });

  it('reports a change after the last signature', async () => {
    const changed = Buffer.concat([signed, Buffer.from('% more')]);

    await expect(service.verify(changed, 't1')).resolves.toMatchObject({ verdict: 'modified' });
  });
});

describe('verification with the keys of a tenant', () => {
  it('tells sealed, changed and foreign documents apart, also after the key was replaced', async () => {
    const { keys } = createSigningKeys();
    const verifier = new PdfSignatureVerificationService(keys);
    const sealed = await new PlatformPdfSealService(keys).sealOrThrow(await createPdf(), { tenantId: 't1' });

    await keys.rotatePlatformSealKey('t1');

    await expect(verifier.verify(sealed, 't1')).resolves.toMatchObject({
      verdict: 'valid',
      signatures: [{ valid: true, keyKind: 'platform_seal' }],
    });
    await expect(verifier.verify(sealed, 't2')).resolves.toMatchObject({ verdict: 'invalid' });
    await expect(verifier.verify(Buffer.concat([sealed, Buffer.from('\n% appended\n')]), 't1')).resolves.toMatchObject({
      verdict: 'modified',
    });
  });
});
