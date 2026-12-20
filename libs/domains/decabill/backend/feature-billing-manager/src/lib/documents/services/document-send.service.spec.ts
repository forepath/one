// Collaborators of other agents are mocked (their modules are not loaded).
jest.mock('./document-signing.service', () => ({ DocumentSigningService: class {} }));
jest.mock('./document-notifications.service', () => ({ DocumentNotificationsService: class {} }));
jest.mock('./document-render.service', () => ({ DocumentRenderService: class {} }));

import { createHash } from 'node:crypto';

import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, InternalServerErrorException } from '@nestjs/common';

import {
  DocumentBlockType,
  DocumentEventType,
  DocumentFieldType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSource,
  DocumentStatus,
} from '../constants/document.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import type { DocumentDefinition } from '../utils/document-definition.types';

import {
  DocumentSendService,
  documentContentStorageKey,
  documentDefaultExpiryDays,
  renderPartiesOf,
} from './document-send.service';

const DOC_ID = '11111111-1111-4111-8111-111111111111';
const BLOCK_ID = '22222222-2222-4222-8222-222222222222';
const definition: DocumentDefinition = {
  roles: [
    { key: 'client', label: 'Client' },
    { key: 'contractor', label: 'Contractor' },
  ],
  blocks: [
    { id: 't1', type: DocumentBlockType.TEXT, markdown: 'Contract with {{customer.company}}. [[text:client:ref?]]' },
    { id: 'bb', type: DocumentBlockType.BUILDING_BLOCK, buildingBlockId: BLOCK_ID, roleMap: { a: 'contractor' } },
    { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['client', 'contractor'] },
  ],
};

function doc(overrides: Partial<DocumentEntity> = {}): DocumentEntity {
  return {
    id: DOC_ID,
    tenantId: 'default',
    number: 'DOC-2026-00007',
    title: 'Service contract',
    language: 'de',
    status: DocumentStatus.DRAFT,
    source: DocumentSource.EDITOR,
    definition,
    reminderFirstDays: 3,
    reminderIntervalDays: 5,
    allowPaper: false,
    sharedWithCustomer: false,
    ...overrides,
  } as DocumentEntity;
}

function signer(roleKey: string, overrides: Partial<DocumentPartyEntity> = {}): DocumentPartyEntity {
  return {
    id: `party-${roleKey}`,
    documentId: DOC_ID,
    kind: DocumentPartyKind.EXTERNAL,
    action: DocumentPartyAction.SIGN,
    roleKey,
    name: `Name ${roleKey}`,
    email: `${roleKey}@example.com`,
    signingOrder: 1,
    status: DocumentPartyStatus.PENDING,
    ...overrides,
  } as DocumentPartyEntity;
}

describe('DocumentSendService', () => {
  const manager = {};
  const dataSource = { transaction: jest.fn(async (run: (m: unknown) => unknown) => await run(manager)) };
  const documents = { lockByIdOrThrow: jest.fn(), update: jest.fn(), findById: jest.fn() };
  const parties = { listForDocument: jest.fn(), update: jest.fn() };
  const links = { listForDocument: jest.fn().mockResolvedValue([]) };
  const fields = { createMany: jest.fn() };
  const events = { append: jest.fn() };
  const blocks = { resolve: jest.fn() };
  const variables = { resolve: jest.fn() };
  const sources = { validateSources: jest.fn().mockResolvedValue([]) };
  const render = { renderContent: jest.fn() };
  const signing = { startSigning: jest.fn() };
  const notifications = { sent: jest.fn() };
  const seal = { sealOrThrow: jest.fn() };
  const storedFiles = { reserve: jest.fn(), registerFromBuffer: jest.fn() };
  const fileStorage = { writeFile: jest.fn() };
  const auditLog = { log: jest.fn() };
  const outputLanguage = { defaultLanguage: jest.fn().mockReturnValue('en') };
  const service = new DocumentSendService(
    dataSource as never,
    documents as never,
    parties as never,
    links as never,
    fields as never,
    events as never,
    blocks as never,
    variables as never,
    sources as never,
    render as never,
    signing as never,
    notifications as never,
    seal as never,
    storedFiles as never,
    fileStorage as never,
    auditLog as never,
    outputLanguage as never,
  );
  const blockMarkdown = '§1 Signed by [[name:contractor:bb_n1]] on {{document.date}}';

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env['DOCUMENT_DEFAULT_EXPIRY_DAYS'];
    documents.lockByIdOrThrow.mockResolvedValue(doc());
    documents.update.mockImplementation(async (_id: string, data: Partial<DocumentEntity>) => doc(data));
    documents.findById.mockImplementation(async () => doc({ status: DocumentStatus.IN_PROGRESS }));
    parties.listForDocument.mockResolvedValue([signer('client'), signer('contractor')]);
    blocks.resolve.mockResolvedValue({
      problems: [],
      markdownFor: () => blockMarkdown,
      versionFor: () => ({ versionId: 'v-3', version: 3, blockId: BLOCK_ID, markdown: {} }),
    });
    variables.resolve.mockResolvedValue({ 'customer.company': 'ACME GmbH', 'document.date': '19.12.2026' });
    storedFiles.reserve.mockResolvedValue({ id: 'reserved', shas: { short: 'abc1234', long: 'x'.repeat(40) } });
    storedFiles.registerFromBuffer.mockResolvedValue({ id: 'stored-content' });
    render.renderContent.mockResolvedValue({
      pdf: Buffer.from('%PDF-rendered'),
      pageCount: 2,
      fieldAreas: {
        ref: [{ page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.05 }],
        bb_n1: [{ page: 1, x: 0.1, y: 0.4, w: 0.3, h: 0.05 }],
        sig_sig_client: [{ page: 2, x: 0.1, y: 0.5, w: 0.3, h: 0.1 }],
        sig_sig_contractor: [{ page: 2, x: 0.5, y: 0.5, w: 0.3, h: 0.1 }],
      },
    });
    seal.sealOrThrow.mockResolvedValue(Buffer.from('%PDF-sealed'));
  });

  describe('prepare', () => {
    it('freezes building block versions and substitutes variables', async () => {
      const result = await service.prepare(doc());

      expect(result.problems).toEqual([]);
      expect(result.frozen?.blocks[0]).toEqual({
        id: 't1',
        type: DocumentBlockType.TEXT,
        markdown: 'Contract with ACME GmbH. [[text:client:ref?]]',
      });
      expect(result.frozen?.blocks[1]).toMatchObject({
        versionId: 'v-3',
        version: 3,
        markdown: '§1 Signed by [[name:contractor:bb_n1]] on 19\\.12\\.2026',
      });
      expect(result.fields.map((field) => field.id)).toEqual(['ref', 'bb_n1', 'sig_sig_client', 'sig_sig_contractor']);
      expect(result.buildingBlocks).toEqual([{ blockId: 'bb', buildingBlockId: BLOCK_ID, version: 3 }]);
    });

    it('reports missing building block translations', async () => {
      blocks.resolve.mockResolvedValue({
        problems: [{ blockId: 'bb', buildingBlockId: BLOCK_ID, problem: 'missing_language' }],
        markdownFor: () => undefined,
        versionFor: () => undefined,
      });

      const result = await service.prepare(doc());

      expect(result.problems).toContain('block "bb": the building block has no de text');
      expect(result.frozen).toBeUndefined();
    });

    it('reports unresolved variables, missing signers and past expiry', async () => {
      variables.resolve.mockResolvedValue({ 'document.date': '19.12.2026' });
      parties.listForDocument.mockResolvedValue([signer('client')]);

      const result = await service.prepare(doc({ expiresAt: new Date('2020-01-01') }));

      expect(result.problems).toEqual(
        expect.arrayContaining([
          'variable {{customer.company}} has no value (link the matching object)',
          'role "contractor" needs exactly one signer (has 0)',
          'the expiry date lies in the past',
        ]),
      );
    });

    it('ignores replaced parties and requires a field per signer', async () => {
      parties.listForDocument.mockResolvedValue([
        signer('client', { status: DocumentPartyStatus.REPLACED }),
        signer('client', { id: 'p2' }),
        signer('contractor'),
      ]);

      expect((await service.prepare(doc())).problems).toEqual([]);

      const onlyText: DocumentDefinition = {
        roles: definition.roles,
        blocks: [{ id: 't1', type: DocumentBlockType.TEXT, markdown: '[[text:client:x]]' }],
      };

      expect((await service.prepare(doc({ definition: onlyText }))).problems).toEqual([
        'role "contractor" has no field to sign',
      ]);
    });
  });

  describe('send', () => {
    it('renders, seals, archives, creates fields, freezes and starts signing', async () => {
      const result = await service.send(DOC_ID, 'admin-1');
      const storageKey = documentContentStorageKey('default', 'DOC-2026-00007');

      expect(storageKey).toBe('default/DOC-2026-00007/DOC-2026-00007-content.pdf');
      expect(storedFiles.reserve).toHaveBeenCalledWith('default', FileStorageScope.documentsSigned, storageKey);
      expect(render.renderContent).toHaveBeenCalledWith(
        expect.objectContaining({
          language: 'de',
          number: 'DOC-2026-00007',
          documentIdShort: 'abc1234',
          parties: [
            expect.objectContaining({ roleKey: 'client', roleLabel: 'Client', name: 'Name client' }),
            expect.objectContaining({ roleKey: 'contractor', roleLabel: 'Contractor' }),
          ],
        }),
      );
      expect(seal.sealOrThrow).toHaveBeenCalledWith(
        Buffer.from('%PDF-rendered'),
        expect.objectContaining({ documentId: 'abc1234' }),
      );
      expect(fileStorage.writeFile).toHaveBeenCalledWith(
        FileStorageScope.documentsSigned,
        storageKey,
        Buffer.from('%PDF-sealed'),
      );
      expect(storedFiles.registerFromBuffer).toHaveBeenCalledWith(
        expect.objectContaining({
          scope: FileStorageScope.documentsSigned,
          storageKey,
          content: Buffer.from('%PDF-sealed'),
        }),
      );
      expect(fields.createMany).toHaveBeenCalledWith(
        DOC_ID,
        expect.arrayContaining([
          expect.objectContaining({
            fieldKey: 'sig_sig_client',
            type: DocumentFieldType.SIGNATURE,
            roleKey: 'client',
            required: true,
            blockId: 'sig',
            areas: [{ page: 2, x: 0.1, y: 0.5, w: 0.3, h: 0.1 }],
          }),
          expect.objectContaining({ fieldKey: 'ref', required: false }),
        ]),
        manager,
      );

      const update = documents.update.mock.calls[0][1] as Partial<DocumentEntity>;

      expect(update).toMatchObject({
        status: DocumentStatus.IN_PROGRESS,
        contentStorageKey: storageKey,
        contentStoredFileId: 'stored-content',
        contentSha256: createHash('sha256').update(Buffer.from('%PDF-sealed')).digest('hex'),
        contentPageCount: 2,
      });
      expect((update.expiresAt as Date).getTime() - (update.sentAt as Date).getTime()).toBe(30 * 86_400_000);
      expect((update.nextReminderAt as Date).getTime() - (update.sentAt as Date).getTime()).toBe(3 * 86_400_000);
      expect(update.frozenDefinition?.blocks[1]).toMatchObject({ versionId: 'v-3', version: 3 });
      expect(events.append).toHaveBeenCalledWith(expect.objectContaining({ type: DocumentEventType.SENT }), manager);
      expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.send' }));
      expect(notifications.sent).toHaveBeenCalled();
      expect(signing.startSigning).toHaveBeenCalledWith(DOC_ID);
      expect(result.status).toBe(DocumentStatus.IN_PROGRESS);
    });

    it('uses the expiry setting and keeps the document sent when inviting fails', async () => {
      process.env['DOCUMENT_DEFAULT_EXPIRY_DAYS'] = '10';
      signing.startSigning.mockRejectedValueOnce(new Error('mail down'));

      await service.send(DOC_ID);

      const update = documents.update.mock.calls[0][1] as Partial<DocumentEntity>;

      expect(documentDefaultExpiryDays()).toBe(10);
      expect((update.expiresAt as Date).getTime() - (update.sentAt as Date).getTime()).toBe(10 * 86_400_000);
      expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.send', level: 'error' }));
    });

    it('rejects documents that are not drafts', async () => {
      documents.lockByIdOrThrow.mockResolvedValue(doc({ status: DocumentStatus.IN_PROGRESS }));

      await expect(service.send(DOC_ID)).rejects.toThrow('Only drafts can be sent');
      expect(render.renderContent).not.toHaveBeenCalled();
    });

    it('rejects with the problem list before rendering', async () => {
      parties.listForDocument.mockResolvedValue([]);

      await expect(service.send(DOC_ID)).rejects.toMatchObject({
        response: {
          message: 'The document cannot be sent',
          errors: expect.arrayContaining(['at least one signer is required']),
        },
      });
      await expect(service.send(DOC_ID)).rejects.toThrow(BadRequestException);
      expect(storedFiles.reserve).not.toHaveBeenCalled();
    });

    it('fails when the renderer did not place every field', async () => {
      render.renderContent.mockResolvedValue({ pdf: Buffer.from('%PDF-'), pageCount: 1, fieldAreas: {} });

      await expect(service.send(DOC_ID)).rejects.toThrow(InternalServerErrorException);
      expect(fileStorage.writeFile).not.toHaveBeenCalled();
    });
  });

  it('renders only active signers with their role labels', () => {
    expect(
      renderPartiesOf(definition, [
        signer('client', { status: DocumentPartyStatus.REPLACED }),
        signer('client', { name: 'New' }),
        signer('x', { action: DocumentPartyAction.CC, roleKey: null }),
      ]),
    ).toEqual([expect.objectContaining({ roleKey: 'client', roleLabel: 'Client', name: 'New' })]);
  });
});
