import { DocumentPartyKind } from '@decabill/documents-api';
import { PDFDocument } from 'pdf-lib';

import { evidenceOf, mergePdfs, shortFingerprint, signedDocumentStorageKey, signerOf } from './signed-document.utils';

describe('utils for signed documents', () => {
  const evidence = { partyId: 'p1', signerName: 'Ada', signerEmail: 'ada@example.com' } as never;

  it('keeps the place of signed documents', () => {
    expect(signedDocumentStorageKey('t1', 'DOC-1')).toBe('t1/DOC-1/DOC-1-signed.pdf');
  });

  it('needs the evidence of every signature', () => {
    expect(evidenceOf(new Map([['p1', evidence]]), 'p1')).toBe(evidence);
    expect(() => evidenceOf(new Map(), 'p1')).toThrow('Signature evidence of party p1 is missing');
  });

  it('signs for accounts and for people without one', () => {
    const subject = { commonName: 'Ada', email: 'ada@example.com' };

    expect(signerOf({ kind: DocumentPartyKind.CUSTOMER, userId: 'u1' } as never, evidence)).toEqual({
      type: 'user',
      ownerId: 'u1',
      subject,
    });
    expect(signerOf({ kind: DocumentPartyKind.EXTERNAL, externalSignerId: 'e1' } as never, evidence)).toEqual({
      type: 'external_signer',
      ownerId: 'e1',
      subject,
    });
    expect(signerOf({ kind: DocumentPartyKind.EMPLOYEE } as never, evidence)).toMatchObject({ ownerId: null });
  });

  it('shortens fingerprints with and without prefix', () => {
    expect(shortFingerprint('sha256:0123456789abcdefff')).toBe('sha256:0123456789abcdef');
    expect(shortFingerprint('0123456789abcdefff')).toBe('sha256:0123456789abcdef');
  });

  it('puts the protocol behind the content', async () => {
    const pdfOf = async (width: number) => {
      const pdf = await PDFDocument.create();

      pdf.addPage([width, 100]);

      return await pdf.save();
    };
    const merged = await PDFDocument.load(await mergePdfs(await pdfOf(300), await pdfOf(200), 'NDA', 'de'), {
      updateMetadata: false,
    });

    expect(merged.getPages().map((page) => page.getWidth())).toEqual([300, 200]);
    expect([merged.getTitle(), merged.getProducer()]).toEqual(['NDA', 'Decabill']);
  });
});
