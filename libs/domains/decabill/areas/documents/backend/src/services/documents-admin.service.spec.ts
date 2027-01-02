import {
  DocumentEventType,
  DocumentLinkType,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentStatus,
} from '@decabill/documents-api';
import { BadRequestException } from '@nestjs/common';

import type { DocumentPartyEntity } from '../entities/document-party.entity';
import {
  createAdminDocumentsFixture,
  CUSTOMER_ID,
  DOC_ID,
  EMPLOYEE_ID,
  OFFER_ID,
  PARTY_ID,
  documentEntity,
  party,
} from '../testing/admin-documents.testing';

describe('DocumentsAdminService', () => {
  let f: ReturnType<typeof createAdminDocumentsFixture>;

  beforeEach(() => {
    f = createAdminDocumentsFixture();
  });

  describe('void', () => {
    it('voids documents in progress, invalidates access and notifies', async () => {
      f.documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));

      await f.service.void(DOC_ID, ' wrong contract ', EMPLOYEE_ID);

      expect(f.documents.update).toHaveBeenCalledWith(
        DOC_ID,
        expect.objectContaining({ status: DocumentStatus.VOIDED, voidReason: 'wrong contract', nextReminderAt: null }),
        f.manager,
      );
      expect(f.events.append).toHaveBeenCalledWith(
        expect.objectContaining({ type: DocumentEventType.VOIDED }),
        f.manager,
      );
      expect(f.invitations.invalidateAccess).toHaveBeenCalledWith(DOC_ID);
      expect(f.notifications.voided).toHaveBeenCalled();
      expect(f.auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.void' }));
    });

    it('rejects drafts and terminal documents', async () => {
      f.documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.COMPLETED }));

      await expect(f.service.void(DOC_ID, 'x')).rejects.toThrow('Only documents in progress can be voided');
      expect(f.invitations.invalidateAccess).not.toHaveBeenCalled();
    });
  });

  describe('replace party / resend', () => {
    it('replaces an unsigned signer with the same role and order and reinvites', async () => {
      f.documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));
      f.parties.getById.mockResolvedValue(party({ status: DocumentPartyStatus.INVITED, signingOrder: 2 }));
      f.parties.create.mockImplementation(async (data: Partial<DocumentPartyEntity>) =>
        party({ ...data, id: 'new-party' }),
      );

      await f.service.replaceParty(DOC_ID, PARTY_ID, {
        kind: DocumentPartyKind.EXTERNAL,
        name: 'Bob',
        email: 'BOB@example.com',
      });

      expect(f.parties.create).toHaveBeenCalledWith(
        expect.objectContaining({
          roleKey: 'client',
          signingOrder: 2,
          email: 'bob@example.com',
          status: DocumentPartyStatus.PENDING,
        }),
        f.manager,
      );
      expect(f.parties.update).toHaveBeenCalledWith(
        PARTY_ID,
        { status: DocumentPartyStatus.REPLACED, replacedByPartyId: 'new-party' },
        f.manager,
      );
      expect(f.invitations.invalidatePartyAccess).toHaveBeenCalledWith(PARTY_ID);
      expect(f.invitations.reinviteParty).toHaveBeenCalledWith(DOC_ID, 'new-party');
    });

    it('does not replace signed parties', async () => {
      f.documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));
      f.parties.getById.mockResolvedValue(party({ status: DocumentPartyStatus.SIGNED }));

      await expect(
        f.service.replaceParty(DOC_ID, PARTY_ID, {
          kind: DocumentPartyKind.EXTERNAL,
          name: 'Bob',
          email: 'bob@example.com',
        }),
      ).rejects.toThrow('Only signers who have not signed or declined can be replaced');
    });

    it('resends invitations of invited signers only', async () => {
      f.documents.getById.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));
      f.parties.getById.mockResolvedValue(party({ status: DocumentPartyStatus.PENDING }));
      await expect(f.service.resendInvitation(DOC_ID, PARTY_ID)).rejects.toThrow(BadRequestException);

      f.parties.getById.mockResolvedValue(party({ status: DocumentPartyStatus.VIEWED }));
      await f.service.resendInvitation(DOC_ID, PARTY_ID, EMPLOYEE_ID);
      expect(f.invitations.reinviteParty).toHaveBeenCalledWith(DOC_ID, PARTY_ID);
    });
  });

  it('adds links under the document lock and refreshes the customer', async () => {
    f.documents.lockByIdOrThrow.mockResolvedValue(documentEntity());
    f.links.customerUserIdFromLinks.mockResolvedValueOnce(CUSTOMER_ID);

    await f.service.addLink(DOC_ID, { linkType: DocumentLinkType.OFFER, targetId: OFFER_ID }, EMPLOYEE_ID);

    expect(f.links.addLink).toHaveBeenCalledWith(DOC_ID, DocumentLinkType.OFFER, OFFER_ID, EMPLOYEE_ID, f.manager);
    expect(f.documents.update).toHaveBeenCalledWith(DOC_ID, { customerUserId: CUSTOMER_ID }, f.manager);
  });
});
