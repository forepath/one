import { SigningKeyOwnerType, type SignPdfInput } from '@decabill/signing-api';

import { SigningApiService } from './signing-api.service';

describe('SigningApiService', () => {
  const content = Buffer.from('pdf');
  const sealed = Buffer.from('sealed');
  const keys = {
    getSignerKey: jest.fn().mockResolvedValue({
      entity: { id: 'k1', certificateSerial: '01', fingerprint: 'sha256:ab', privateKey: 'secret' },
      material: {},
    }),
    getTenantCertificateName: () => 'Acme GmbH',
  };
  const seals = { seal: jest.fn().mockResolvedValue(sealed), sealOrThrow: jest.fn().mockResolvedValue(sealed) };
  const signatures = { signDetached: jest.fn().mockResolvedValue('sig'), signPdf: jest.fn().mockResolvedValue(sealed) };
  const api = new SigningApiService(keys as never, seals as never, signatures as never);

  it('seals documents', async () => {
    await expect(api.seal(content, { documentId: 'abc1234' })).resolves.toBe(sealed);
    await expect(api.sealOrThrow(content, { tenantId: 't1' })).resolves.toBe(sealed);
    expect(seals.seal).toHaveBeenCalledWith(content, { documentId: 'abc1234' });
    expect(seals.sealOrThrow).toHaveBeenCalledWith(content, { tenantId: 't1' });
  });

  it('gives back only public data of a key', async () => {
    const subject = { commonName: 'Jane Doe' };

    await expect(api.getSignerKey('t1', SigningKeyOwnerType.USER, 'u1', subject)).resolves.toEqual({
      id: 'k1',
      certificateSerial: '01',
      fingerprint: 'sha256:ab',
    });
    expect(keys.getSignerKey).toHaveBeenCalledWith('t1', 'user', 'u1', subject);
  });

  it('signs data and documents', async () => {
    const input = { tenantId: 't1', keyId: 'k1' } as SignPdfInput;

    await expect(api.signDetached('t1', 'k1', content)).resolves.toBe('sig');
    await expect(api.signPdf(content, input)).resolves.toBe(sealed);
    expect(signatures.signPdf).toHaveBeenCalledWith(content, input);
    expect(api.getTenantCertificateName()).toBe('Acme GmbH');
  });
});
