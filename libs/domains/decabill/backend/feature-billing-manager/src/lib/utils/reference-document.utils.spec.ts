import { ReferenceDocumentOwner } from '../constants/customer-reference.constants';

import { mapReferenceDocument } from './reference-document.utils';

describe('mapReferenceDocument', () => {
  it('answers sizes as numbers and without the path of the file', () => {
    const createdAt = new Date('2026-12-16T00:00:00Z');
    const row = {
      id: 'd1',
      ownerType: ReferenceDocumentOwner.CUSTOMER_REFERENCE,
      ownerId: 'r1',
      fileName: 'po.pdf',
      contentType: 'application/pdf',
      byteSize: '2048',
      uploadedByAdmin: true,
      storagePath: 'secret',
      createdAt,
    };

    expect(mapReferenceDocument(row as never, false)).toEqual({
      id: 'd1',
      ownerType: 'customer_reference',
      ownerId: 'r1',
      fileName: 'po.pdf',
      contentType: 'application/pdf',
      byteSize: 2048,
      caption: null,
      uploadedByAdmin: true,
      deletable: false,
      createdAt,
    });
  });
});
