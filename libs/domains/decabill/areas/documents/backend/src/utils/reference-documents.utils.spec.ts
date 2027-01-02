import { ReferenceDocumentOwner } from '@decabill/documents-api';

import type { ReferenceDocumentEntity } from '../entities/reference-document.entity';

import { mapReferenceDocument, referenceDocumentFileName, referenceDocumentHeaders } from './reference-documents.utils';

describe('referenceDocumentFileName', () => {
  it('drops path parts and forces the detected extension', () => {
    expect(referenceDocumentFileName('../../etc/passwd.html', 'application/pdf')).toBe('passwd.pdf');
    expect(referenceDocumentFileName('C:\\orders\\PO 4711.xml', 'application/xml')).toBe('PO 4711.xml');
    expect(referenceDocumentFileName('', 'image/png')).toBe('document.png');
    expect(referenceDocumentFileName('...hidden', 'application/pdf')).toBe('document.pdf');
  });
});

describe('mapReferenceDocument', () => {
  it('leaves out where the file is stored', () => {
    const row = {
      id: 'd1',
      ownerType: ReferenceDocumentOwner.SUPPLIER_INVOICE,
      storageKey: 'secret',
      byteSize: '12',
    } as ReferenceDocumentEntity;
    const mapped = mapReferenceDocument(row, true);

    expect(mapped).toMatchObject({ id: 'd1', byteSize: 12, caption: null, deletable: true });
    expect(JSON.stringify(mapped)).not.toContain('secret');
  });
});

describe('referenceDocumentHeaders', () => {
  it('always downloads, with the name of the file', () => {
    expect(
      referenceDocumentHeaders({ contentType: 'application/pdf', fileName: "Bestellung (ü)'*.pdf", size: 7 }),
    ).toEqual({
      'Content-Type': 'application/pdf',
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': '7',
      'Content-Disposition':
        'attachment; filename="Bestellung______.pdf"; filename*=UTF-8\'\'Bestellung%20%28%C3%BC%29%27%2A.pdf',
    });
  });

  it('sends XML as plain bytes', () => {
    expect(
      referenceDocumentHeaders({ contentType: 'application/xml', fileName: 'a.xml', size: 1 })['Content-Type'],
    ).toBe('application/octet-stream');
  });
});
