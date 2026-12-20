// Collaborators of other agents are mocked (their modules are not loaded).
jest.mock('./document-signing.service', () => ({ DocumentSigningService: class {} }));
jest.mock('./document-notifications.service', () => ({ DocumentNotificationsService: class {} }));
jest.mock('./document-render.service', () => ({ DocumentRenderService: class {} }));
jest.mock('./document-templates.service', () => ({ DocumentTemplatesService: class {} }));

import { UserRole } from '@forepath/identity/backend';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import {
  DocumentBlockType,
  DocumentEventType,
  DocumentLinkType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSource,
  DocumentStatus,
} from '../constants/document.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import type { DocumentDefinition } from '../utils/document-definition.types';

import { DocumentPartyResolver } from './documents-admin-parties.service';
import { DocumentsAdminService, documentSourceOf } from './documents-admin.service';

const DOC_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
const EMPLOYEE_ID = '33333333-3333-4333-8333-333333333333';
const TEMPLATE_VERSION_ID = '44444444-4444-4444-8444-444444444444';
const PARTY_ID = '55555555-5555-4555-8555-555555555555';
const OFFER_ID = '66666666-6666-4666-8666-666666666666';
const SOURCE_ID = '77777777-7777-4777-8777-777777777777';
const definition: DocumentDefinition = {
  roles: [
    { key: 'client', label: 'Client' },
    { key: 'contractor', label: 'Contractor' },
  ],
  blocks: [
    { id: 'b1', type: DocumentBlockType.TEXT, markdown: 'Hello {{customer.company}} [[date:client:d1]]' },
    { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['client', 'contractor'] },
  ],
};

function documentEntity(overrides: Partial<DocumentEntity> = {}): DocumentEntity {
  return {
    id: DOC_ID,
    tenantId: 'default',
    number: 'DOC-2026-00001',
    title: 'Contract',
    language: 'en',
    status: DocumentStatus.DRAFT,
    source: DocumentSource.EDITOR,
    definition,
    allowPaper: false,
    sharedWithCustomer: false,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  } as DocumentEntity;
}

function party(overrides: Partial<DocumentPartyEntity> = {}): DocumentPartyEntity {
  return {
    id: PARTY_ID,
    documentId: DOC_ID,
    tenantId: 'default',
    kind: DocumentPartyKind.EXTERNAL,
    action: DocumentPartyAction.SIGN,
    roleKey: 'client',
    name: 'Jane',
    email: 'jane@example.com',
    signingOrder: 1,
    status: DocumentPartyStatus.PENDING,
    ...overrides,
  } as DocumentPartyEntity;
}

describe('DocumentsAdminService', () => {
  const manager = {};
  const dataSource = { transaction: jest.fn(async (run: (m: unknown) => unknown) => await run(manager)) };
  const documents = {
    findByIdOrThrow: jest.fn(),
    findById: jest.fn(),
    lockByIdOrThrow: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    deleteDraft: jest.fn(),
    listForAdmin: jest.fn(),
  };
  const parties = {
    listForDocument: jest.fn(),
    listForDocuments: jest.fn(),
    replaceForDraft: jest.fn(),
    findOrThrow: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  };
  const fields = { listForDocument: jest.fn().mockResolvedValue([]) };
  const events = { append: jest.fn(), listForDocument: jest.fn().mockResolvedValue([]) };
  const numbers = { nextDocumentNumber: jest.fn() };
  const links = {
    isLinkType: jest.fn((value: string) => Object.values(DocumentLinkType).includes(value as DocumentLinkType)),
    addLink: jest.fn(),
    removeLink: jest.fn(),
    listForDocument: jest.fn().mockResolvedValue([]),
    describeLinks: jest.fn(async (rows: unknown[]) => rows),
    customerUserIdFromLinks: jest.fn().mockResolvedValue(null),
    documentIdsForTarget: jest.fn(),
  };
  const users = { findByIdForTenant: jest.fn() };
  const customerProfiles = { findByUserId: jest.fn() };
  const employeeProfiles = { findByUserId: jest.fn().mockResolvedValue(null) };
  const partyResolver = new DocumentPartyResolver(users as never, customerProfiles as never, employeeProfiles as never);
  const blocks = {
    resolve: jest.fn(async () => ({ problems: [], markdownFor: () => undefined, versionFor: () => undefined })),
  };
  const sources = { pageCount: jest.fn(), validateSources: jest.fn().mockResolvedValue([]) };
  const templates = { instantiate: jest.fn() };
  const render = { renderContent: jest.fn() };
  const sender = {
    prepare: jest.fn().mockResolvedValue({
      problems: ['role "client" needs exactly one signer (has 0)'],
      fields: [],
      buildingBlocks: [],
    }),
    send: jest.fn(),
    languageOf: jest.fn((document: DocumentEntity) => document.language),
  };
  const variables = { resolve: jest.fn().mockResolvedValue({}) };
  const signing = { invalidateAccess: jest.fn(), invalidatePartyAccess: jest.fn(), reinviteParty: jest.fn() };
  const notifications = { created: jest.fn(), updated: jest.fn(), deleted: jest.fn(), voided: jest.fn() };
  const outputLanguage = {
    defaultLanguage: jest.fn().mockReturnValue('en'),
    forCustomer: jest.fn().mockResolvedValue('de'),
    forEmployee: jest.fn().mockResolvedValue('en'),
  };
  const auditLog = { log: jest.fn() };
  const fileStorage = { readFile: jest.fn() };
  const signatures = { find: jest.fn().mockResolvedValue([]) };
  const search = { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() };
  const service = new DocumentsAdminService(
    dataSource as never,
    documents as never,
    parties as never,
    fields as never,
    events as never,
    numbers as never,
    links as never,
    partyResolver,
    blocks as never,
    sources as never,
    templates as never,
    render as never,
    sender as never,
    variables as never,
    signing as never,
    notifications as never,
    outputLanguage as never,
    auditLog as never,
    fileStorage as never,
    signatures as never,
    search as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    numbers.nextDocumentNumber.mockResolvedValue({ number: 'DOC-2026-00001', numberScope: 'default' });
    documents.create.mockImplementation(async (data: Partial<DocumentEntity>) => documentEntity({ ...data }));
    documents.update.mockImplementation(async (_id: string, data: Partial<DocumentEntity>) => documentEntity(data));
    parties.replaceForDraft.mockImplementation(async (_id: string, rows: DocumentPartyEntity[]) =>
      rows.map((row, index) => party({ ...row, id: `p${index}` })),
    );
    parties.listForDocument.mockResolvedValue([]);
    parties.listForDocuments.mockResolvedValue([]);
    users.findByIdForTenant.mockImplementation(async (id: string) =>
      id === CUSTOMER_ID
        ? { id, email: 'customer@example.com', role: UserRole.USER }
        : id === EMPLOYEE_ID
          ? { id, email: 'admin@example.com', role: UserRole.ADMIN }
          : null,
    );
    customerProfiles.findByUserId.mockImplementation(async (id: string) =>
      id === CUSTOMER_ID
        ? { firstName: 'Max', lastName: 'Muster', company: 'ACME', city: 'Berlin', postalCode: '10115' }
        : null,
    );
    blocks.resolve.mockResolvedValue({ problems: [], markdownFor: () => undefined, versionFor: () => undefined });
  });

  describe('create', () => {
    it('creates a blank draft with a number, default title and tenant default language', async () => {
      const result = await service.create({}, EMPLOYEE_ID);

      expect(numbers.nextDocumentNumber).toHaveBeenCalledWith(expect.any(Number), manager);
      expect(documents.create).toHaveBeenCalledWith(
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
        manager,
      );
      expect(events.append).toHaveBeenCalledWith(expect.objectContaining({ type: DocumentEventType.CREATED }), manager);
      expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.create' }));
      expect(notifications.created).toHaveBeenCalled();
      expect(search.scheduleUpsert).toHaveBeenCalledWith('documents', expect.objectContaining({ id: DOC_ID }));
      expect(result.number).toBe('DOC-2026-00001');
      expect(result.sendProblems).toEqual(['role "client" needs exactly one signer (has 0)']);
    });

    it('instantiates a template version in the first customer party language and derives the customer', async () => {
      templates.instantiate.mockResolvedValue({ title: 'Vertrag', definition, templateId: 'tpl-1' });

      await service.create(
        {
          templateVersionId: TEMPLATE_VERSION_ID,
          parties: [{ kind: DocumentPartyKind.CUSTOMER, userId: CUSTOMER_ID, roleKey: 'client' }],
        },
        EMPLOYEE_ID,
      );

      expect(outputLanguage.forCustomer).toHaveBeenCalledWith(CUSTOMER_ID);
      expect(templates.instantiate).toHaveBeenCalledWith(TEMPLATE_VERSION_ID, 'de');
      expect(documents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Vertrag',
          language: 'de',
          templateId: 'tpl-1',
          templateVersionId: TEMPLATE_VERSION_ID,
        }),
        manager,
      );
      expect(parties.replaceForDraft).toHaveBeenCalledWith(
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
        manager,
      );
      expect(documents.update).toHaveBeenCalledWith(DOC_ID, { customerUserId: CUSTOMER_ID }, manager);
    });

    it('creates a draft from an uploaded PDF as one PDF block', async () => {
      sources.pageCount.mockResolvedValue(3);

      await service.create({ sourceStoredFileId: SOURCE_ID, title: 'Scan' });

      expect(documents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          source: DocumentSource.UPLOAD,
          definition: {
            roles: [],
            blocks: [{ id: 'pdf_1', type: DocumentBlockType.PDF, storedFileId: SOURCE_ID, pageCount: 3, fields: [] }],
          },
        }),
        manager,
      );
    });

    it('rejects invalid definitions with the error list', async () => {
      const broken = { roles: [], blocks: [{ id: 'b1', type: DocumentBlockType.TEXT, markdown: '{{unknown.var}}' }] };

      await expect(service.create({ definition: broken as DocumentDefinition })).rejects.toMatchObject({
        response: { message: 'Invalid document definition', errors: ['block "b1": unknown variable {{unknown.var}}'] },
      });
      expect(documents.create).not.toHaveBeenCalled();
    });

    it('rejects two signers for one role and copy recipients with a role', async () => {
      await expect(
        service.create({
          definition,
          parties: [
            { kind: DocumentPartyKind.EXTERNAL, name: 'A', email: 'a@example.com', roleKey: 'client' },
            { kind: DocumentPartyKind.EXTERNAL, name: 'B', email: 'b@example.com', roleKey: 'client' },
          ],
        }),
      ).rejects.toMatchObject({ response: { errors: ['party 2: role "client" already has a signer'] } });

      await expect(
        service.create({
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
        service.create({ parties: [{ kind: DocumentPartyKind.CUSTOMER, userId: OFFER_ID, roleKey: 'client' }] }),
      ).rejects.toThrow('customers must be accounts with a customer profile of this tenant');

      users.findByIdForTenant.mockResolvedValueOnce({ id: EMPLOYEE_ID, email: 'x@example.com', role: UserRole.USER });
      await expect(
        service.create({ parties: [{ kind: DocumentPartyKind.EMPLOYEE, userId: EMPLOYEE_ID }] }),
      ).rejects.toThrow('employees must be admin or manager accounts');
    });

    it('checks every link target', async () => {
      links.addLink.mockRejectedValueOnce(new NotFoundException('Link target offer missing'));

      await expect(
        service.create({ links: [{ linkType: DocumentLinkType.OFFER, targetId: OFFER_ID }] }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('update / delete', () => {
    it('only changes drafts', async () => {
      documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));

      await expect(service.update(DOC_ID, { title: 'New' })).rejects.toThrow('Only drafts can be changed');
    });

    it('replaces parties and recomputes the customer', async () => {
      documents.lockByIdOrThrow.mockResolvedValue(documentEntity());

      await service.update(DOC_ID, {
        title: ' New ',
        parties: [{ kind: DocumentPartyKind.CUSTOMER, userId: CUSTOMER_ID, roleKey: 'client' }],
      });

      expect(parties.replaceForDraft).toHaveBeenCalled();
      expect(documents.update).toHaveBeenCalledWith(
        DOC_ID,
        expect.objectContaining({ title: 'New', customerUserId: CUSTOMER_ID }),
        manager,
      );
      expect(notifications.updated).toHaveBeenCalled();
    });

    it('validates a changed definition against the existing parties', async () => {
      documents.lockByIdOrThrow.mockResolvedValue(documentEntity());
      parties.listForDocument.mockResolvedValue([party({ roleKey: 'contractor' })]);

      await expect(
        service.update(DOC_ID, { definition: { roles: [{ key: 'client', label: 'Client' }], blocks: [] } }),
      ).rejects.toMatchObject({ response: { errors: ['party 1: unknown role "contractor"'] } });
    });

    it('deletes drafts only', async () => {
      documents.findByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.COMPLETED }));
      await expect(service.delete(DOC_ID)).rejects.toThrow('Only drafts can be deleted');

      documents.findByIdOrThrow.mockResolvedValue(documentEntity());
      documents.deleteDraft.mockResolvedValue(true);
      await service.delete(DOC_ID, EMPLOYEE_ID);
      expect(notifications.deleted).toHaveBeenCalled();
      expect(search.scheduleDelete).toHaveBeenCalledWith('documents', DOC_ID);
      expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.delete' }));
    });
  });

  describe('void', () => {
    it('voids documents in progress, invalidates access and notifies', async () => {
      documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));

      await service.void(DOC_ID, ' wrong contract ', EMPLOYEE_ID);

      expect(documents.update).toHaveBeenCalledWith(
        DOC_ID,
        expect.objectContaining({ status: DocumentStatus.VOIDED, voidReason: 'wrong contract', nextReminderAt: null }),
        manager,
      );
      expect(events.append).toHaveBeenCalledWith(expect.objectContaining({ type: DocumentEventType.VOIDED }), manager);
      expect(signing.invalidateAccess).toHaveBeenCalledWith(DOC_ID);
      expect(notifications.voided).toHaveBeenCalled();
      expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.void' }));
    });

    it('rejects drafts and terminal documents', async () => {
      documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.COMPLETED }));

      await expect(service.void(DOC_ID, 'x')).rejects.toThrow('Only documents in progress can be voided');
      expect(signing.invalidateAccess).not.toHaveBeenCalled();
    });
  });

  describe('replace party / resend', () => {
    it('replaces an unsigned signer with the same role and order and reinvites', async () => {
      documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));
      parties.findOrThrow.mockResolvedValue(party({ status: DocumentPartyStatus.INVITED, signingOrder: 2 }));
      parties.create.mockImplementation(async (data: Partial<DocumentPartyEntity>) =>
        party({ ...data, id: 'new-party' }),
      );

      await service.replaceParty(DOC_ID, PARTY_ID, {
        kind: DocumentPartyKind.EXTERNAL,
        name: 'Bob',
        email: 'BOB@example.com',
      });

      expect(parties.create).toHaveBeenCalledWith(
        expect.objectContaining({
          roleKey: 'client',
          signingOrder: 2,
          email: 'bob@example.com',
          status: DocumentPartyStatus.PENDING,
        }),
        manager,
      );
      expect(parties.update).toHaveBeenCalledWith(
        PARTY_ID,
        { status: DocumentPartyStatus.REPLACED, replacedByPartyId: 'new-party' },
        manager,
      );
      expect(signing.invalidatePartyAccess).toHaveBeenCalledWith(PARTY_ID);
      expect(signing.reinviteParty).toHaveBeenCalledWith(DOC_ID, 'new-party');
    });

    it('does not replace signed parties', async () => {
      documents.lockByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));
      parties.findOrThrow.mockResolvedValue(party({ status: DocumentPartyStatus.SIGNED }));

      await expect(
        service.replaceParty(DOC_ID, PARTY_ID, {
          kind: DocumentPartyKind.EXTERNAL,
          name: 'Bob',
          email: 'bob@example.com',
        }),
      ).rejects.toThrow('Only signers who have not signed or declined can be replaced');
    });

    it('resends invitations of invited signers only', async () => {
      documents.findByIdOrThrow.mockResolvedValue(documentEntity({ status: DocumentStatus.IN_PROGRESS }));
      parties.findOrThrow.mockResolvedValue(party({ status: DocumentPartyStatus.PENDING }));
      await expect(service.resendInvitation(DOC_ID, PARTY_ID)).rejects.toThrow(BadRequestException);

      parties.findOrThrow.mockResolvedValue(party({ status: DocumentPartyStatus.VIEWED }));
      await service.resendInvitation(DOC_ID, PARTY_ID, EMPLOYEE_ID);
      expect(signing.reinviteParty).toHaveBeenCalledWith(DOC_ID, PARTY_ID);
    });
  });

  describe('list / links / files', () => {
    it('lists the documents linked to a target', async () => {
      links.documentIdsForTarget.mockResolvedValue([DOC_ID]);
      documents.listForAdmin.mockResolvedValue({ items: [documentEntity()], total: 1 });
      parties.listForDocuments.mockResolvedValue([
        party({ status: DocumentPartyStatus.SIGNED }),
        party({ action: DocumentPartyAction.CC, roleKey: null }),
      ]);

      const page = await service.list({ limit: 10, offset: 0, linkType: DocumentLinkType.OFFER, targetId: OFFER_ID });

      expect(links.documentIdsForTarget).toHaveBeenCalledWith(DocumentLinkType.OFFER, OFFER_ID);
      expect(documents.listForAdmin).toHaveBeenCalledWith(expect.objectContaining({ ids: [DOC_ID] }));
      expect(page.items[0].partyCounts).toEqual({ signers: 1, signed: 1, cc: 1 });
    });

    it('requires link type and target together', async () => {
      await expect(service.list({ limit: 10, offset: 0, targetId: OFFER_ID })).rejects.toThrow(BadRequestException);
    });

    it('adds links under the document lock and refreshes the customer', async () => {
      documents.lockByIdOrThrow.mockResolvedValue(documentEntity());
      links.customerUserIdFromLinks.mockResolvedValueOnce(CUSTOMER_ID);

      await service.addLink(DOC_ID, { linkType: DocumentLinkType.OFFER, targetId: OFFER_ID }, EMPLOYEE_ID);

      expect(links.addLink).toHaveBeenCalledWith(DOC_ID, DocumentLinkType.OFFER, OFFER_ID, EMPLOYEE_ID, manager);
      expect(documents.update).toHaveBeenCalledWith(DOC_ID, { customerUserId: CUSTOMER_ID }, manager);
    });

    it('serves the final PDF of completed documents only', async () => {
      documents.findByIdOrThrow.mockResolvedValue(
        documentEntity({ status: DocumentStatus.IN_PROGRESS, finalStorageKey: null }),
      );
      await expect(service.readFinal(DOC_ID)).rejects.toThrow(NotFoundException);

      documents.findByIdOrThrow.mockResolvedValue(
        documentEntity({ status: DocumentStatus.COMPLETED, finalStorageKey: 'default/DOC/DOC-signed.pdf' }),
      );
      fileStorage.readFile.mockResolvedValue(Buffer.from('%PDF-'));
      await expect(service.readFinal(DOC_ID)).resolves.toEqual({
        buffer: Buffer.from('%PDF-'),
        filename: 'DOC-2026-00001-signed.pdf',
      });
    });
  });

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
});
