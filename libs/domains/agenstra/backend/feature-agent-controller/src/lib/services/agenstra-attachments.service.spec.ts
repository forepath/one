import { BadRequestException } from '@nestjs/common';

import { AgenstraAttachmentOwnerType } from '../entities/attachment.enums';
import { KnowledgeNodeType } from '../entities/knowledge-node.enums';
import { toAttachmentEvent } from '../notifications/chat/chat-events.utils';

import { AgenstraAttachmentsService } from './agenstra-attachments.service';

describe('AgenstraAttachmentsService', () => {
  const attachmentRepo = {
    save: jest.fn(async (row) => ({ ...row, createdAt: new Date('2026-01-01T00:00:00.000Z') })),
    create: jest.fn((row) => row),
    find: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
  };
  const ticketRepo = { findOne: jest.fn(), createQueryBuilder: jest.fn() };
  const knowledgeRepo = { findOne: jest.fn(), createQueryBuilder: jest.fn() };
  const ticketActivityRepo = { create: jest.fn((row) => row), save: jest.fn() };
  const knowledgeActivityRepo = { create: jest.fn((row) => row), save: jest.fn() };
  const clientsRepository = { findByIdOrThrow: jest.fn() };
  const fileStorage = { writeAgenstraAttachmentFile: jest.fn(), readAgenstraAttachmentFile: jest.fn() };
  const fileSystemProxy = { writeSystemFile: jest.fn() };
  const notificationPublisher = { publish: jest.fn() };
  const service = new AgenstraAttachmentsService(
    attachmentRepo as never,
    ticketRepo as never,
    knowledgeRepo as never,
    ticketActivityRepo as never,
    knowledgeActivityRepo as never,
    clientsRepository as never,
    fileStorage as never,
    fileSystemProxy as never,
    notificationPublisher as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('stores ticket attachments under generated keys and records activity', async () => {
    ticketRepo.findOne.mockResolvedValue({ id: 'ticket-1', clientId: 'client-1' });

    const result = await service.uploadForTicket(
      'ticket-1',
      { buffer: Buffer.from('hello'), originalname: '../notes.txt', mimetype: 'text/plain' },
      'user-1',
    );

    expect(result.fileName).toBe('notes.txt');
    expect(result.ownerType).toBe(AgenstraAttachmentOwnerType.TICKET);
    expect(fileStorage.writeAgenstraAttachmentFile).toHaveBeenCalledWith(
      expect.stringContaining('client-1/ticket/ticket-1/'),
      Buffer.from('hello'),
    );
    expect(ticketActivityRepo.save).toHaveBeenCalledWith(expect.objectContaining({ actionType: 'ATTACHMENT_ADDED' }));
    expect(notificationPublisher.publish).toHaveBeenCalledWith('attachment.created', toAttachmentEvent(result));
  });

  it('strips control characters from attachment file names', async () => {
    ticketRepo.findOne.mockResolvedValue({ id: 'ticket-1', clientId: 'client-1' });

    const result = await service.uploadForTicket(
      'ticket-1',
      { buffer: Buffer.from('x'), originalname: 're\tport\x01\x7f.txt', mimetype: 'text/plain' },
      'user-1',
    );

    expect(result.fileName).toBe('report.txt');
  });

  it('rejects missing files before storing bytes', async () => {
    ticketRepo.findOne.mockResolvedValue({ id: 'ticket-1', clientId: 'client-1' });

    await expect(service.uploadForTicket('ticket-1', undefined)).rejects.toBeInstanceOf(BadRequestException);
    expect(fileStorage.writeAgenstraAttachmentFile).not.toHaveBeenCalled();
  });

  it('mirrors attachment context into the agent read-only context path', async () => {
    const row = {
      id: 'att-1',
      clientId: 'client-1',
      ownerType: AgenstraAttachmentOwnerType.CHAT,
      ownerId: 'owner-1',
      fileName: 'brief.pdf',
      contentType: 'application/pdf',
      byteSize: '3',
      storageKey: 'k',
      contentSha256: 'abc',
      createdByUserId: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };

    attachmentRepo.find.mockResolvedValue([row]);
    fileStorage.readAgenstraAttachmentFile.mockResolvedValue(Buffer.from('pdf'));

    const result = await service.resolveContextAttachments({
      clientId: 'client-1',
      agentId: 'agent-1',
      attachmentIds: ['att-1'],
    });

    expect(fileSystemProxy.writeSystemFile).toHaveBeenCalledWith(
      'client-1',
      'agent-1',
      expect.stringContaining('/opt/agenstra/context/client-1/chat/owner-1/att-1-brief.pdf'),
      Buffer.from('pdf'),
      { contentType: 'application/pdf' },
    );
    expect(result[0].agentPath).toContain('/opt/agenstra/context/client-1/chat/owner-1/att-1-brief.pdf');
  });

  it('sanitizes legacy stored file names when mirroring into the agent context path', async () => {
    attachmentRepo.find.mockResolvedValue([
      {
        id: 'att-2',
        clientId: 'client-1',
        ownerType: AgenstraAttachmentOwnerType.CHAT,
        ownerId: 'owner-1',
        fileName: 'legacy\tname.txt',
        contentType: 'text/plain',
        byteSize: '1',
        storageKey: 'k2',
        contentSha256: 'def',
        createdByUserId: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    fileStorage.readAgenstraAttachmentFile.mockResolvedValue(Buffer.from('x'));

    const result = await service.resolveContextAttachments({
      clientId: 'client-1',
      agentId: 'agent-1',
      attachmentIds: ['att-2'],
    });

    expect(result[0].agentPath).toBe('/opt/agenstra/context/client-1/chat/owner-1/att-2-legacyname.txt');
  });

  it('stores knowledge page attachments only for pages', async () => {
    knowledgeRepo.findOne.mockResolvedValue({ id: 'page-1', clientId: 'client-1', nodeType: KnowledgeNodeType.PAGE });

    const result = await service.uploadForKnowledgePage('page-1', { buffer: Buffer.from('x'), originalname: 'p.md' });

    expect(result.ownerType).toBe(AgenstraAttachmentOwnerType.KNOWLEDGE_PAGE);
    expect(knowledgeActivityRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: 'ATTACHMENT_ADDED' }),
    );
  });
});
