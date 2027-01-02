import { DocumentLinkType, DocumentPartyAction, DocumentPartyStatus, DocumentStatus } from '@decabill/documents-api';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import {
  createAdminDocumentsFixture,
  DOC_ID,
  OFFER_ID,
  documentEntity,
  party,
} from '../testing/admin-documents.testing';

describe('DocumentReadsService', () => {
  let f: ReturnType<typeof createAdminDocumentsFixture>;

  beforeEach(() => {
    f = createAdminDocumentsFixture();
  });

  it('lists the documents linked to a target', async () => {
    f.links.documentIdsForTarget.mockResolvedValue([DOC_ID]);
    f.documents.listForAdmin.mockResolvedValue({ items: [documentEntity()], total: 1 });
    f.parties.listForDocuments.mockResolvedValue([
      party({ status: DocumentPartyStatus.SIGNED }),
      party({ action: DocumentPartyAction.CC, roleKey: null }),
    ]);

    const page = await f.reads.list({ limit: 10, offset: 0, linkType: DocumentLinkType.OFFER, targetId: OFFER_ID });

    expect(f.links.documentIdsForTarget).toHaveBeenCalledWith(DocumentLinkType.OFFER, OFFER_ID);
    expect(f.documents.listForAdmin).toHaveBeenCalledWith(expect.objectContaining({ ids: [DOC_ID] }));
    expect(page.items[0].partyCounts).toEqual({ signers: 1, signed: 1, cc: 1 });
  });

  it('requires link type and target together', async () => {
    await expect(f.reads.list({ limit: 10, offset: 0, targetId: OFFER_ID })).rejects.toThrow(BadRequestException);
  });

  it('serves the final PDF of completed documents only', async () => {
    f.documents.getById.mockResolvedValue(
      documentEntity({ status: DocumentStatus.IN_PROGRESS, finalStorageKey: null }),
    );
    await expect(f.reads.readFinal(DOC_ID)).rejects.toThrow(NotFoundException);

    f.documents.getById.mockResolvedValue(
      documentEntity({ status: DocumentStatus.COMPLETED, finalStorageKey: 'default/DOC/DOC-signed.pdf' }),
    );
    f.fileStorage.readFile.mockResolvedValue(Buffer.from('%PDF-'));
    await expect(f.reads.readFinal(DOC_ID)).resolves.toEqual({
      buffer: Buffer.from('%PDF-'),
      filename: 'DOC-2026-00001-signed.pdf',
    });
  });
});
