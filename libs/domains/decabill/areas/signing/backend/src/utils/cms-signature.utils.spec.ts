import type { SigningKeyMaterial } from '../types/signing-key.types';

import { createDetachedCmsSignature, verifyDetachedCmsSignature } from './cms-signature.utils';
import { createLeafCertificate, createRootCertificate } from './signing-crypto.utils';

describe('CMS signatures', () => {
  const data = Buffer.from('signed bytes');
  let root: SigningKeyMaterial;
  let signer: SigningKeyMaterial;
  let cms: Buffer;

  beforeAll(async () => {
    root = await createRootCertificate({ commonName: 'Root' }, 100);
    signer = await createLeafCertificate({ commonName: 'Jane Doe' }, root, 50);
    cms = await createDetachedCmsSignature(data, signer, [root.certificate]);
  });

  it('accepts a signature of a trusted root', async () => {
    const result = await verifyDetachedCmsSignature(cms, data, [root.certificate], new Date());

    expect(result).toMatchObject({ valid: true, intact: true, trusted: true });
    expect(result.signerSubject).toContain('Jane Doe');
    expect(result.signerCertificateDer?.equals(Buffer.from(signer.certificate.rawData))).toBe(true);
  });

  it('separates an unchanged signature from a trusted one', async () => {
    await expect(verifyDetachedCmsSignature(cms, data, [])).resolves.toMatchObject({
      valid: false,
      intact: true,
      trusted: false,
    });
  });

  it('notices changed data', async () => {
    await expect(verifyDetachedCmsSignature(cms, Buffer.from('other'), [root.certificate])).resolves.toMatchObject({
      valid: false,
      intact: false,
    });
  });

  it('answers with an error for content that is no signature', async () => {
    const result = await verifyDetachedCmsSignature(Buffer.from('nothing'), data, [root.certificate]);

    expect(result).toMatchObject({ valid: false, intact: false, trusted: false });
    expect(result.error).toBeTruthy();
  });
});
