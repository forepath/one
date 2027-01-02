import {
  DocumentBlockType,
  type DocumentDefinition,
  DocumentPartyAction,
  DocumentPartyStatus,
  DocumentSource,
  DocumentStatus,
} from '@decabill/documents-api';

import { definition, documentEntity, party, SOURCE_ID } from '../testing/admin-documents.testing';

import { documentSourceOf, mapAdminDocument, mapAdminDocumentListItem } from './admin-document.utils';

describe('admin-document.utils', () => {
  it('derives the document source from its blocks', () => {
    const pdf: DocumentDefinition['blocks'][number] = {
      id: 'p',
      type: DocumentBlockType.PDF,
      storedFileId: SOURCE_ID,
      pageCount: 1,
      fields: [],
    };

    expect(documentSourceOf({ roles: [], blocks: [pdf] })).toBe(DocumentSource.UPLOAD);
    expect(
      documentSourceOf({ roles: [], blocks: [pdf, { id: 't', type: DocumentBlockType.TEXT, markdown: 'x' }] }),
    ).toBe(DocumentSource.MIXED);
    expect(documentSourceOf(definition)).toBe(DocumentSource.EDITOR);
  });

  it('counts who has to sign, who did and who gets a copy', () => {
    const rows = [
      party({ status: DocumentPartyStatus.SIGNED }),
      party({ status: DocumentPartyStatus.REPLACED }),
      party({ action: DocumentPartyAction.CC, roleKey: null }),
    ];

    expect(mapAdminDocumentListItem(documentEntity(), rows, 'de')).toMatchObject({
      language: 'de',
      partyCounts: { signers: 1, signed: 1, cc: 1 },
      createdAt: '2026-12-01T00:00:00.000Z',
      sentAt: null,
    });
  });

  it('names the role of a party and offers the final file only when the document is complete', () => {
    const rows = { language: 'en' as const, parties: [party()], links: [], fields: [], events: [], signatures: [] };
    const detail = mapAdminDocument(documentEntity({ finalStorageKey: 'x' }), {
      ...rows,
      sendProblems: ['x'],
      buildingBlocks: [],
    });

    expect(detail).toMatchObject({ hasFinal: false, hasContent: false, sendProblems: ['x'] });
    expect(detail.parties[0]).toMatchObject({ roleLabel: 'Client', userId: null, signedAt: null });
    expect(
      mapAdminDocument(documentEntity({ status: DocumentStatus.COMPLETED, finalStorageKey: 'x' }), {
        ...rows,
        sendProblems: [],
        buildingBlocks: [],
      }).hasFinal,
    ).toBe(true);
  });
});
