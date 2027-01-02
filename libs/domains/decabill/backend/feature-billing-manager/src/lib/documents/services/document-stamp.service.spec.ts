import { PDFDocument, PDFHexString, PDFName } from 'pdf-lib';

import { DocumentFieldType, DocumentSignatureMethod } from '../constants/document.constants';

import {
  DocumentStampService,
  formatSignedAt,
  signatureStampLines,
  type StampSignature,
} from './document-stamp.service';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const signature: StampSignature = {
  roleKey: 'client',
  signerName: 'Jörg Müller',
  signedAt: new Date('2026-12-19T13:05:00Z'),
  timeZone: 'Europe/Berlin',
  location: 'München',
  method: DocumentSignatureMethod.ELECTRONIC,
  signatureIdShort: '1a2b3c4d',
  keyFingerprintShort: 'sha256:0123456789abcdef',
  signatureImage: PNG,
};

/** A document with the field of a seal. The seal itself is not real, because stamping removes it anyway. */
async function createSealedPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const { context, catalog } = document;
  const page = document.addPage([595, 842]);

  document.addPage([595, 842]);

  const seal = context.register(context.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3], Contents: PDFHexString.of('00') }));
  const field = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      Rect: [0, 0, 0, 0],
      T: PDFHexString.fromText('Seal'),
      V: seal,
      P: page.ref,
    }),
  );

  page.node.set(PDFName.of('Annots'), context.obj([field]));
  catalog.set(PDFName.of('AcroForm'), context.register(context.obj({ Fields: [field], SigFlags: 3 })));

  return Buffer.from(await document.save({ useObjectStreams: false }));
}

const hasSeal = (pdf: Uint8Array): boolean => Buffer.from(pdf).includes('/ByteRange', 0, 'latin1');

describe('document stamps', () => {
  jest.setTimeout(30_000);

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

  it('stamps images and values into the content and removes the content seal', async () => {
    const sealed = await createSealedPdf();

    expect(hasSeal(sealed)).toBe(true);

    const stamped = await new DocumentStampService().stamp({
      contentPdf: sealed,
      language: 'de',
      signatures: [signature],
      fields: [
        {
          fieldKey: 'sig',
          type: DocumentFieldType.SIGNATURE,
          roleKey: 'client',
          areas: [{ page: 2, x: 0.1, y: 0.7, w: 0.3, h: 0.08 }],
        },
        {
          fieldKey: 'text',
          type: DocumentFieldType.TEXT,
          roleKey: 'client',
          areas: [{ page: 1, x: 0.1, y: 0.2, w: 0.4, h: 0.03 }],
          value: 'Zürich – Straße Ω',
        },
        {
          fieldKey: 'ok',
          type: DocumentFieldType.CHECKBOX,
          roleKey: 'client',
          areas: [{ page: 1, x: 0.1, y: 0.3, w: 0.03, h: 0.02 }],
          value: 'true',
        },
        // Unknown page and unsigned role: ignored.
        {
          fieldKey: 'x',
          type: DocumentFieldType.SIGNATURE,
          roleKey: 'other',
          areas: [{ page: 9, x: 0, y: 0, w: 1, h: 1 }],
        },
      ],
    });
    const reloaded = await PDFDocument.load(stamped);

    expect(hasSeal(stamped)).toBe(false);
    expect(reloaded.getPageCount()).toBe(2);
    expect(reloaded.getForm().getFields()).toHaveLength(0);
    // The Unicode font is embedded (subset) for the stamps and values.
    expect(stamped.includes('LiberationSans', 0, 'latin1')).toBe(true);
  });
});
