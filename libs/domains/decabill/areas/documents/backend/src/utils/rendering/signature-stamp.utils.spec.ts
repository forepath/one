import { DocumentSignatureMethod } from '@decabill/documents-api';

import type { StampSignature } from '../../types/document-stamps.types';

import { formatSignedAt, signatureStampLines } from './signature-stamp.utils';

const signature: StampSignature = {
  roleKey: 'client',
  signerName: 'Jörg Müller',
  signedAt: new Date('2026-12-19T13:05:00Z'),
  timeZone: 'Europe/Berlin',
  location: 'München',
  method: DocumentSignatureMethod.ELECTRONIC,
  signatureIdShort: '1a2b3c4d',
  keyFingerprintShort: 'sha256:0123456789abcdef',
};

describe('signature-stamp.utils', () => {
  it('builds the stamp lines in the document language with the signer time zone', () => {
    expect(signatureStampLines('de', signature)).toEqual([
      'Elektronisch unterschrieben von Jörg Müller',
      '19.12.2026, 14:05 (Europe/Berlin)',
      'Ort: München',
      'Signatur-ID 1a2b3c4d, Schlüssel sha256:0123456789abcdef',
    ]);
    expect(signatureStampLines('en', { ...signature, method: DocumentSignatureMethod.PAPER, location: null })).toEqual([
      'Signed on paper by Jörg Müller',
      '19 Dec 2026, 14:05 (Europe/Berlin)',
      'Signature ID 1a2b3c4d, Key sha256:0123456789abcdef',
    ]);
    expect(formatSignedAt('en', signature.signedAt, 'Not/AZone')).toBe('19 Dec 2026, 13:05 (UTC)');
  });
});
