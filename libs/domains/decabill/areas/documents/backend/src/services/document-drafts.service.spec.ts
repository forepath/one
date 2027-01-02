import {
  DocumentBlockType,
  type DocumentDefinition,
  DocumentEventType,
  DocumentLinkType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentSource,
  DocumentStatus,
} from '@decabill/documents-api';
import { UserRole } from '@forepath/shared/backend/util-access';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import {
  createAdminDocumentsFixture,
  CUSTOMER_ID,
  DOC_ID,
  EMPLOYEE_ID,
  OFFER_ID,
  SOURCE_ID,
  TEMPLATE_VERSION_ID,
  definition,
  documentEntity,
  party,
} from '../testing/admin-documents.testing';

describe('DocumentDraftsService', () => {
  let f: ReturnType<typeof createAdminDocumentsFixture>;

  beforeEach(() => {
    f = createAdminDocumentsFixture();
  });

  describe('create', () => {
    it('creates a blank draft with a number, default title and tenant default language', async () => {
      const result = await f.drafts.create({}, EMPLOYEE_ID);

      expect(f.numbers.nextDocumentNumber).toHaveBeenCalledWith(expect.any(Number), f.manager);
      expect(f.documents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          number: 'DOC-2026-00001',
          title: 'Document',
          language: 'en',
          status: DocumentStatus.DRAFT,
          definition: { roles: [], blocks: [] },
          createdByUserId: EMPLOYEE_ID,
          reminderFirstDays: 3,
          reminderIntervalDays: 5,
        }),
        f.manager,
      );
      expect(f.events.append).toHaveBeenCalledWith(
        expect.objectContaining({ type: DocumentEventType.CREATED }),
        f.manager,
      );
      expect(f.auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.create' }));
      expect(f.notifications.created).toHaveBeenCalled();
      expect(f.search.scheduleUpsert).toHaveBeenCalledWith('documents', expect.objectContaining({ id: DOC_ID }));
      expect(result.number).toBe('DOC-2026-00001');
      expect(result.sendProblems).toEqual(['role "client" needs exactly one signer (has 0)']);
    });

    it('instantiates a template version in the first customer party language and derives the customer', async () => {
      f.templates.instantiate.mockResolvedValue({ title: 'Vertrag', definition, templateId: 'tpl-1' });

      await f.drafts.create(
        {
          templateVersionId: TEMPLATE_VERSION_ID,
          parties: [{ kind: DocumentPartyKind.CUSTOMER, userId: CUSTOMER_ID, roleKey: 'client' }],
        },
        EMPLOYEE_ID,
      );

      expect(f.outputLanguage.forCustomer).toHaveBeenCalledWith(CUSTOMER_ID);
      expect(f.templates.instantiate).toHaveBeenCalledWith(TEMPLATE_VERSION_ID, 'de');
      expect(f.documents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Vertrag',
          language: 'de',
          templateId: 'tpl-1',
          templateVersionId: TEMPLATE_VERSION_ID,
        }),
        f.manager,
      );
      expect(f.parties.replaceForDraft).toHaveBeenCalledWith(
        DOC_ID,
        [
          expect.objectContaining({
            kind: DocumentPartyKind.CUSTOMER,
            userId: CUSTOMER_ID,
            name: 'Max Muster',
            company: 'ACME',
            email: 'customer@example.com',
            addressLines: ['10115 Berlin'],
          }),
        ],
        f.manager,
      );
      expect(f.documents.update).toHaveBeenCalledWith(DOC_ID, { customerUserId: CUSTOMER_ID }, f.manager);
    });

    it('creates a draft from an uploaded PDF as one PDF block', async () => {
      f.sources.pageCount.mockResolvedValue(3);

      await f.drafts.create({ sourceStoredFileId: SOURCE_ID, title: 'Scan' });

      expect(f.documents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          source: DocumentSource.UPLOAD,
          definition: {
            roles: [],
            blocks: [{ id: 'pdf_1', type: DocumentBlockType.PDF, storedFileId: SOURCE_ID, pageCount: 3, fields: [] }],
          },
        }),
        f.manager,
      );
    });

    it('rejects invalid definitions with the error list', async () => {
      const broken = { roles: [], blocks: [{ id: 'b1', type: DocumentBlockType.TEXT, markdown: '{{unknown.var}}' }] };

      await expect(f.drafts.create({ definition: broken as DocumentDefinition })).rejects.toMatchObject({
        response: { message: 'Invalid document definition', errors: ['block "b1": unknown variable {{unknown.var}}'] },
      });
      expect(f.documents.create).not.toHaveBeenCalled();
    });

    it('rejects two signers for one role and copy recipients with a role', async () => {
      await expect(
        f.drafts.create({
          definition,
          parties: [
            { kind: DocumentPartyKind.EXTERNAL, name: 'A', email: 'a@example.com', roleKey: 'client' },
            { kind: DocumentPartyKind.EXTERNAL, name: 'B', email: 'b@example.com', roleKey: 'client' },
          ],
        }),
      ).rejects.toMatchObject({ response: { errors: ['party 2: role "client" already has a signer'] } });

      await expect(
        f.drafts.create({
          definition,
          parties: [
            {
              kind: DocumentPartyKind.EXTERNAL,
              name: 'A',
              email: 'a@example.com',
              roleKey: 'client',
              action: DocumentPartyAction.CC,
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects customers of other tenants and employees without admin or manager role', async () => {
      await expect(
        f.drafts.create({ parties: [{ kind: DocumentPartyKind.CUSTOMER, userId: OFFER_ID, roleKey: 'client' }] }),
      ).rejects.toThrow('customers must be accounts with a customer profile of this tenant');

      f.users.findByIdForTenant.mockResolvedValueOnce({ id: EMPLOYEE_ID, email: 'x@example.com', role: UserRole.USER });
      await expect(
        f.drafts.create({ parties: [{ kind: DocumentPartyKind.EMPLOYEE, userId: EMPLOYEE_ID }] }),
      ).rejects.toThrow('employees must be admin or manager accounts');
    });

    it('checks every link target', async () => {
      f.links.addLink.mockRejectedValueOnce(new NotFoundException('Link target offer missing'));

      await expect(
        f.drafts.create({ links: [{ linkType: DocumentLinkType.OFFER, targetId: OFFER_ID }] }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('update / delete', () => {
    it('only changes drafts', async () => {
      f.documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));

      await expect(f.drafts.update(DOC_ID, { title: 'New' })).rejects.toThrow('Only drafts can be changed');
    });

    it('replaces parties and recomputes the customer', async () => {
      f.documents.lockByIdOrThrow.mockResolvedValue(documentEntity());

      await f.drafts.update(DOC_ID, {
        title: ' New ',
        parties: [{ kind: DocumentPartyKind.CUSTOMER, userId: CUSTOMER_ID, roleKey: 'client' }],
      });

      expect(f.parties.replaceForDraft).toHaveBeenCalled();
      expect(f.documents.update).toHaveBeenCalledWith(
        DOC_ID,
        expect.objectContaining({ title: 'New', customerUserId: CUSTOMER_ID }),
        f.manager,
      );
      expect(f.notifications.updated).toHaveBeenCalled();
    });

    it('validates a changed definition against the existing parties', async () => {
      f.documents.lockByIdOrThrow.mockResolvedValue(documentEntity());
      f.parties.listForDocument.mockResolvedValue([party({ roleKey: 'contractor' })]);

      await expect(
        f.drafts.update(DOC_ID, { definition: { roles: [{ key: 'client', label: 'Client' }], blocks: [] } }),
      ).rejects.toMatchObject({ response: { errors: ['party 1: unknown role "contractor"'] } });
    });

    it('deletes drafts only', async () => {
      f.documents.getById.mockResolvedValue(documentEntity({ status: DocumentStatus.COMPLETED }));
      await expect(f.drafts.delete(DOC_ID)).rejects.toThrow('Only drafts can be deleted');

      f.documents.getById.mockResolvedValue(documentEntity());
      f.documents.deleteDraft.mockResolvedValue(true);
      await f.drafts.delete(DOC_ID, EMPLOYEE_ID);
      expect(f.notifications.deleted).toHaveBeenCalled();
      expect(f.search.scheduleDelete).toHaveBeenCalledWith('documents', DOC_ID);
      expect(f.auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.delete' }));
    });
  });
});
