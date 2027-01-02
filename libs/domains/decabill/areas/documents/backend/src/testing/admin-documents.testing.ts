import {
  DocumentBlockType,
  type DocumentDefinition,
  DocumentLinkType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSource,
  DocumentStatus,
} from '@decabill/documents-api';
import { UserRole } from '@forepath/shared/backend/util-access';

import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentDraftsService } from '../services/document-drafts.service';
import { DocumentPartyResolverService } from '../services/document-party-resolver.service';
import { DocumentReadsService } from '../services/document-reads.service';
import { DocumentTrailService } from '../services/document-trail.service';
import { DocumentsAdminService } from '../services/documents-admin.service';

export const DOC_ID = '11111111-1111-4111-8111-111111111111';
export const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
export const EMPLOYEE_ID = '33333333-3333-4333-8333-333333333333';
export const TEMPLATE_VERSION_ID = '44444444-4444-4444-8444-444444444444';
export const PARTY_ID = '55555555-5555-4555-8555-555555555555';
export const OFFER_ID = '66666666-6666-4666-8666-666666666666';
export const SOURCE_ID = '77777777-7777-4777-8777-777777777777';
export const definition: DocumentDefinition = {
  roles: [
    { key: 'client', label: 'Client' },
    { key: 'contractor', label: 'Contractor' },
  ],
  blocks: [
    { id: 'b1', type: DocumentBlockType.TEXT, markdown: 'Hello {{customer.company}} [[date:client:d1]]' },
    { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['client', 'contractor'] },
  ],
};

export function documentEntity(overrides: Partial<DocumentEntity> = {}): DocumentEntity {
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

export function party(overrides: Partial<DocumentPartyEntity> = {}): DocumentPartyEntity {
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

type Mocks = Record<string, jest.Mock>;

export interface AdminDocumentsFixture {
  manager: object;
  documents: Mocks;
  parties: Mocks;
  events: Mocks;
  numbers: Mocks;
  links: Mocks;
  users: Mocks;
  sources: Mocks;
  templates: Mocks;
  invitations: Mocks;
  notifications: Mocks;
  outputLanguage: Mocks;
  auditLog: Mocks;
  fileStorage: Mocks;
  search: Mocks;
  reads: DocumentReadsService;
  drafts: DocumentDraftsService;
  service: DocumentsAdminService;
}

/** The services of the administration with faked collaborators. The rules for parties are the real ones. */
export function createAdminDocumentsFixture(): AdminDocumentsFixture {
  const manager = {};
  const documents = {
    inTransaction: jest.fn(async (work: (transaction: unknown) => unknown) => await work(manager)),
    getById: jest.fn(),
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
    getById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  };
  const fields = { listForDocument: jest.fn().mockResolvedValue([]) };
  const events = { append: jest.fn(), listForDocument: jest.fn().mockResolvedValue([]) };
  const numbers = { nextDocumentNumber: jest.fn() };
  const links = {
    customerOf: jest.fn(),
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
  const partyResolver = new DocumentPartyResolverService(
    users as never,
    customerProfiles as never,
    employeeProfiles as never,
  );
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
  const invitations = { invalidateAccess: jest.fn(), invalidatePartyAccess: jest.fn(), reinviteParty: jest.fn() };
  const notifications = { created: jest.fn(), updated: jest.fn(), deleted: jest.fn(), voided: jest.fn() };
  const outputLanguage = {
    defaultLanguage: jest.fn().mockReturnValue('en'),
    forCustomer: jest.fn().mockResolvedValue('de'),
    forEmployee: jest.fn().mockResolvedValue('en'),
  };
  const auditLog = { log: jest.fn() };
  const fileStorage = { readFile: jest.fn() };
  const signatures = { listForDocument: jest.fn().mockResolvedValue([]) };
  const search = { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() };
  const trail = new DocumentTrailService(auditLog as never, search as never);
  const reads = new DocumentReadsService(
    documents as never,
    parties as never,
    fields as never,
    events as never,
    signatures as never,
    links as never,
    sender as never,
    fileStorage as never,
  );
  const drafts = new DocumentDraftsService(
    documents as never,
    parties as never,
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
    notifications as never,
    reads,
    trail,
    outputLanguage as never,
  );
  const service = new DocumentsAdminService(
    documents as never,
    parties as never,
    events as never,
    links as never,
    partyResolver,
    sender as never,
    invitations as never,
    notifications as never,
    reads,
    trail,
  );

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

  // As in the service for links: a customer among the parties counts first.
  links.customerOf.mockImplementation(
    async (rows: DocumentPartyEntity[], own: unknown[], transaction: unknown) =>
      rows.find((row) => row.kind === DocumentPartyKind.CUSTOMER && row.userId)?.userId ??
      (await links.customerUserIdFromLinks(own, transaction)),
  );

  return {
    manager,
    documents,
    parties,
    events,
    numbers,
    links,
    users,
    sources,
    templates,
    invitations,
    notifications,
    outputLanguage,
    auditLog,
    fileStorage,
    search,
    reads,
    drafts,
    service,
  };
}
