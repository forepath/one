import { SigningKeyKind, SigningKeyOwnerType, type SignPdfInput } from '@decabill/signing-api';
import { Logger, NotFoundException } from '@nestjs/common';

import { createPdf, createSigningKeys } from '../testing/signing-keys.testing';
import { extractPdfSignatures } from '../utils/pdf-signature-reader.utils';
import { verifyDetachedRaw } from '../utils/signing-crypto.utils';

import { PdfSignatureVerificationService } from './pdf-signature-verification.service';
import { PlatformPdfSealService } from './platform-pdf-seal.service';
import { SignerSignaturesService } from './signer-signatures.service';

describe('SignerSignaturesService', () => {
  const { keys, repository } = createSigningKeys();
  const service = new SignerSignaturesService(keys);
  const seals = new PlatformPdfSealService(keys);
  const verifier = new PdfSignatureVerificationService(keys);
  const createKey = (ownerId: string, commonName: string) =>
    keys.getSignerKey('t1', SigningKeyOwnerType.USER, ownerId, { commonName });
  const signAs = (keyId: string, name: string, ownerId: string | null = null): SignPdfInput => ({
    tenantId: 't1',
    keyId,
    fallback: { type: SigningKeyOwnerType.USER, ownerId, subject: { commonName: name } },
    signature: {
      fieldName: `Signer-${name}`,
      name,
      reason: 'Signed DOC-2026-00001',
      location: 'München',
      // Certificates are checked at the time of the signature, so it is after the key was issued.
      signingTime: new Date(Date.now() + 60_000),
    },
  });

  beforeAll(() => void jest.spyOn(Logger.prototype, 'log').mockImplementation());
  afterAll(() => jest.restoreAllMocks());

  it('adds the signature of every person with their own key, and all stay valid below the seal', async () => {
    const jane = await createKey('u1', 'Jane Doe');
    const joerg = await createKey('u2', 'Jörg Müller');
    let pdf = await createPdf();

    pdf = await service.signPdf(pdf, signAs(jane.entity.id, 'Jane Doe'));
    pdf = await service.signPdf(pdf, signAs(joerg.entity.id, 'Jörg Müller'));
    pdf = await seals.sealOrThrow(pdf, { tenantId: 't1', signingTime: new Date(Date.now() + 120_000) });

    const { verdict, signatures } = await verifier.verify(pdf, 't1');

    expect(verdict).toBe('valid');
    expect(signatures.map(({ keyKind, signerName, error }) => [keyKind, signerName, error])).toEqual([
      [SigningKeyKind.SIGNER, 'Jane Doe', undefined],
      [SigningKeyKind.SIGNER, 'Jörg Müller', undefined],
      [SigningKeyKind.PLATFORM_SEAL, 'Acme GmbH', undefined],
    ]);
    expect(signatures[0].certificateFingerprint).toBe(jane.entity.fingerprint);
    expect(signatures[1].certificateFingerprint).toBe(joerg.entity.fingerprint);
    expect(extractPdfSignatures(pdf)[0]).toMatchObject({ reason: 'Signed DOC-2026-00001', location: 'München' });
  });

  it('still signs with a key that was replaced', async () => {
    const { entity } = await createKey('u3', 'Ada');

    await repository.retire(entity.id);

    const { verdict, signatures } = await verifier.verify(
      await service.signPdf(await createPdf(), signAs(entity.id, 'Ada')),
      't1',
    );

    expect(verdict).toBe('valid');
    expect(signatures[0].certificateFingerprint).toBe(entity.fingerprint);
  });

  it('uses the current key of the person when the other one is missing', async () => {
    const { entity } = await createKey('u4', 'Max');
    const signed = await service.signPdf(await createPdf(), signAs('missing', 'Max', 'u4'));

    expect((await verifier.verify(signed, 't1')).signatures[0].certificateFingerprint).toBe(entity.fingerprint);
  });

  it('fails when nobody knows whose key it is', async () => {
    await expect(service.signPdf(await createPdf(), signAs('missing', 'Max'))).rejects.toThrow(
      'Signer key owner of a party is unknown',
    );
  });

  it('signs any data', async () => {
    const { entity, material } = await createKey('u5', 'Eva');
    const data = Buffer.from('evidence');
    const signature = await service.signDetached('t1', entity.id, data);

    await expect(verifyDetachedRaw(material.publicKey, data, signature)).resolves.toBe(true);
    await expect(verifyDetachedRaw(material.publicKey, Buffer.from('other'), signature)).resolves.toBe(false);
    await expect(service.signDetached('t2', entity.id, data)).rejects.toBeInstanceOf(NotFoundException);
  });
});
