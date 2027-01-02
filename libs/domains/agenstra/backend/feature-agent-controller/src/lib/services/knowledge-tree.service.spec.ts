import { ForbiddenException } from '@nestjs/common';
import { IsNull } from 'typeorm';

import {
  KnowledgeActionType,
  KnowledgeActorType,
  KnowledgeNodeType,
  KnowledgeRelationSourceType,
  KnowledgeRelationTargetType,
} from '../entities/knowledge-node.enums';
import { createAgentContentWriter } from '../utils/agent-content-writer.utils';

import { ExternalImportSyncMarkerService } from './external-import-sync-marker.service';
import { KnowledgeTreeService } from './knowledge-tree.service';

describe('KnowledgeTreeService', () => {
  const nodeRepo: any = {
    findOne: jest.fn(),
    find: jest.fn(),
    save: jest.fn(),
    create: jest.fn((v) => v),
    delete: jest.fn(),
    count: jest.fn(),
    createQueryBuilder: jest.fn(),
    manager: {
      transaction: jest.fn(async (fn: (em: unknown) => Promise<unknown>) => {
        const em = {
          getRepository: jest.fn(() => ({
            delete: jest.fn().mockResolvedValue(undefined),
          })),
        };

        return fn(em);
      }),
    },
  };
  const relationRepo: any = {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn((v) => v),
    delete: jest.fn(),
  };
  const pageActivityRepo: any = {
    find: jest.fn(),
    save: jest.fn(),
    create: jest.fn((v) => v),
  };
  const clientsRepository = {} as never;
  const clientUsersRepository = {} as never;
  const usersRepository: any = { findById: jest.fn() };
  const attachmentRepo: any = { find: jest.fn().mockResolvedValue([]) };
  const ticketsService: any = {
    getPrototypePromptByClientSha: jest.fn(),
    assertTicketInClient: jest.fn().mockResolvedValue({ id: 'ticket-1', clientId: 'c1' }),
  };
  const ticketBoardRealtime: any = {
    emitToClient: jest.fn(),
  };
  const knowledgeBoardRealtime: any = {
    emitToClient: jest.fn(),
  };
  const knowledgeEmbeddingIndexService: any = {
    reindexPage: jest.fn(),
    deleteForNode: jest.fn(),
  };
  const searchIndex: any = {
    upsertSafe: jest.fn().mockResolvedValue(undefined),
    deleteSafe: jest.fn().mockResolvedValue(undefined),
  };
  const externalImportSyncMarkerService: Partial<ExternalImportSyncMarkerService> = {
    applyKnowledgeNodeDeleteInTransaction: jest.fn().mockResolvedValue(undefined),
  };
  const service = new KnowledgeTreeService(
    nodeRepo,
    relationRepo,
    pageActivityRepo,
    attachmentRepo,
    clientsRepository,
    clientUsersRepository,
    usersRepository,
    ticketsService,
    ticketBoardRealtime,
    knowledgeBoardRealtime,
    knowledgeEmbeddingIndexService,
    searchIndex,
    externalImportSyncMarkerService as ExternalImportSyncMarkerService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('nextSortOrder', () => {
    it('numbers root nodes among the nodes without a parent', async () => {
      nodeRepo.find.mockResolvedValueOnce([{ sortOrder: 4 }]);

      await expect((service as any).nextSortOrder('c1', null)).resolves.toBe(5);
      // TypeORM 1.x rejects a plain null condition; root siblings need IsNull().
      expect(nodeRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { clientId: 'c1', parentId: IsNull() } }),
      );
    });

    it('numbers child nodes among the siblings of their parent', async () => {
      nodeRepo.find.mockResolvedValueOnce([]);

      await expect((service as any).nextSortOrder('c1', 'parent-1')).resolves.toBe(0);
      expect(nodeRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { clientId: 'c1', parentId: 'parent-1' } }),
      );
    });
  });

  describe('knowledge node webhooks', () => {
    const notificationPublisher = { publish: jest.fn() };
    const publishing = new KnowledgeTreeService(
      nodeRepo,
      relationRepo,
      pageActivityRepo,
      attachmentRepo,
      clientsRepository,
      clientUsersRepository,
      usersRepository,
      ticketsService,
      ticketBoardRealtime,
      knowledgeBoardRealtime,
      knowledgeEmbeddingIndexService,
      searchIndex,
      externalImportSyncMarkerService as ExternalImportSyncMarkerService,
      notificationPublisher as never,
    );

    it('publishes knowledge_node.created with metadata only (no page content)', async () => {
      (publishing as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
      (publishing as any).assertValidParent = jest.fn().mockResolvedValue(undefined);
      (publishing as any).nextSortOrder = jest.fn().mockResolvedValue(0);
      (publishing as any).appendPageActivity = jest.fn().mockResolvedValue(undefined);
      (publishing as any).mapNode = jest.fn().mockResolvedValue({});
      nodeRepo.save.mockImplementation(async (row: any) => ({
        ...row,
        id: row.id ?? 'new-page',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      }));

      await publishing.createNode({
        clientId: 'client-1',
        nodeType: KnowledgeNodeType.PAGE,
        title: ' Runbook ',
        content: 'secret body',
      } as never);

      expect(notificationPublisher.publish).toHaveBeenCalledTimes(1);
      const [type, event] = notificationPublisher.publish.mock.calls[0];

      expect(type).toBe('knowledge_node.created');
      expect(event.data).toEqual(
        expect.objectContaining({
          id: 'new-page',
          clientId: 'client-1',
          nodeType: KnowledgeNodeType.PAGE,
          title: 'Runbook',
        }),
      );
      expect(JSON.stringify(event)).not.toContain('secret body');
    });

    it('publishes knowledge_node.deleted after the node was removed', async () => {
      const node = {
        id: 'node-1',
        clientId: 'client-1',
        nodeType: KnowledgeNodeType.PAGE,
        title: 'Old',
        parentId: null,
        sortOrder: 0,
      };

      (publishing as any).assertNodeReadable = jest.fn().mockResolvedValue(node);
      nodeRepo.count.mockResolvedValueOnce(0);

      await publishing.deleteNode('node-1');

      expect(notificationPublisher.publish).toHaveBeenCalledWith(
        'knowledge_node.deleted',
        expect.objectContaining({
          data: expect.objectContaining({ id: 'node-1', clientId: 'client-1', title: 'Old' }),
        }),
      );
    });
  });

  describe('getTree with search', () => {
    const row = (id: string, nodeType: KnowledgeNodeType, parentId: string | null, title: string) => ({
      id,
      clientId: 'c1',
      nodeType,
      parentId,
      title,
      content: null,
      sortOrder: 0,
      longSha: `${id}-sha`,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    const all = [
      row('root', KnowledgeNodeType.FOLDER, null, 'Handbook'),
      row('sub', KnowledgeNodeType.FOLDER, 'root', 'Guides'),
      row('hit', KnowledgeNodeType.PAGE, 'sub', 'Deploy runbook'),
      row('other', KnowledgeNodeType.PAGE, 'root', 'Unrelated'),
    ];

    it('returns matches inside unmatched folders with their ancestors as context', async () => {
      const toDto = (entity: (typeof all)[number]) => ({ ...entity, shas: { short: '', long: '' }, attachments: [] });

      jest.spyOn(service, 'listNodes').mockResolvedValueOnce([toDto(all[2])] as never);
      nodeRepo.find.mockResolvedValueOnce(all);

      const tree = await service.getTree('c1', undefined, 'runbook');

      expect(service.listNodes).toHaveBeenCalledWith('c1', undefined, 'runbook');
      expect(tree).toHaveLength(1);
      expect(tree[0]).toMatchObject({ id: 'root', searchMatch: false });
      expect(tree[0].children).toHaveLength(1);
      expect(tree[0].children?.[0]).toMatchObject({ id: 'sub', searchMatch: false });
      expect(tree[0].children?.[0].children?.[0]).toMatchObject({ id: 'hit', searchMatch: true });
    });

    it('returns an empty tree without loading ancestors when nothing matches', async () => {
      jest.spyOn(service, 'listNodes').mockResolvedValueOnce([]);

      await expect(service.getTree('c1', undefined, 'nothing')).resolves.toEqual([]);
      expect(nodeRepo.find).not.toHaveBeenCalled();
    });

    it('leaves the unfiltered tree without search flags', async () => {
      const toDto = (entity: (typeof all)[number]) => ({ ...entity, shas: { short: '', long: '' }, attachments: [] });

      jest.spyOn(service, 'listNodes').mockResolvedValueOnce(all.map(toDto) as never);

      const tree = await service.getTree('c1');

      expect(service.listNodes).toHaveBeenCalledWith('c1', undefined);
      expect(tree[0].searchMatch).toBeUndefined();
    });
  });

  it('collects prompt sections for folder subtree and deduplicates pages', async () => {
    (service as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
    relationRepo.find.mockResolvedValue([
      {
        targetType: KnowledgeRelationTargetType.FOLDER,
        targetNodeId: 'folder-1',
      },
      {
        targetType: KnowledgeRelationTargetType.PAGE,
        targetNodeId: 'page-2',
      },
    ]);
    nodeRepo.findOne
      .mockResolvedValueOnce({ id: 'folder-1', clientId: 'c1', nodeType: KnowledgeNodeType.FOLDER })
      .mockResolvedValueOnce({
        id: 'page-2',
        clientId: 'c1',
        nodeType: KnowledgeNodeType.PAGE,
        title: 'P2',
        content: 'B',
      });
    (service as any).collectSubtreePages = jest.fn().mockResolvedValue([
      { id: 'page-1', title: 'P1', content: 'A' },
      { id: 'page-2', title: 'P2', content: 'B' },
    ]);

    const result = await service.collectPromptContextsForSource('c1', KnowledgeRelationSourceType.PAGE, 's1');

    expect(result.promptSections.length).toBe(2);
    expect(result.promptSections[0]).toContain('Knowledge Page: P1');
    expect(result.promptSections[1]).toContain('Knowledge Page: P2');
  });

  it('rejects relation creation for mismatched workspace target', async () => {
    (service as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
    (service as any).getNodeOrThrow = jest.fn().mockResolvedValue({
      id: 'page-1',
      clientId: 'other',
      nodeType: KnowledgeNodeType.PAGE,
    });

    await expect(
      service.createRelation({
        clientId: 'c1',
        sourceType: KnowledgeRelationSourceType.PAGE,
        sourceId: 's1',
        targetType: KnowledgeRelationTargetType.PAGE,
        targetNodeId: 'page-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('importCreateRelation rejects mismatched workspace target without user context', async () => {
    (service as any).getNodeOrThrow = jest.fn().mockResolvedValue({
      id: 'page-1',
      clientId: 'other',
      nodeType: KnowledgeNodeType.PAGE,
    });

    await expect(
      service.importCreateRelation({
        clientId: 'c1',
        sourceType: KnowledgeRelationSourceType.PAGE,
        sourceId: 's1',
        targetType: KnowledgeRelationTargetType.PAGE,
        targetNodeId: 'page-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('creates page-source relation and emits relation + activity events', async () => {
    (service as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
    (service as any).getNodeOrThrow = jest.fn().mockResolvedValue({
      id: 'page-target',
      clientId: 'c1',
      nodeType: KnowledgeNodeType.PAGE,
    });
    relationRepo.save.mockResolvedValue({
      id: 'rel-1',
      clientId: 'c1',
      sourceType: KnowledgeRelationSourceType.PAGE,
      sourceId: 'page-source',
      targetType: KnowledgeRelationTargetType.PAGE,
      targetNodeId: 'page-target',
      targetTicketLongSha: null,
      createdAt: '2024-01-01T00:00:00Z',
    });
    pageActivityRepo.save.mockResolvedValue({
      id: 'act-1',
      pageId: 'page-source',
      occurredAt: '2024-01-01T00:00:00Z',
      actorType: KnowledgeActorType.SYSTEM,
      actorUserId: null,
      actionType: KnowledgeActionType.RELATION_ADDED,
      payload: {},
    });

    await service.createRelation({
      clientId: 'c1',
      sourceType: KnowledgeRelationSourceType.PAGE,
      sourceId: 'page-source',
      targetType: KnowledgeRelationTargetType.PAGE,
      targetNodeId: 'page-target',
    });

    expect(ticketBoardRealtime.emitToClient).toHaveBeenCalledWith(
      'c1',
      'knowledgeRelationChanged',
      expect.objectContaining({
        clientId: 'c1',
        sourceType: KnowledgeRelationSourceType.PAGE,
        sourceId: 'page-source',
      }),
    );
    expect(knowledgeBoardRealtime.emitToClient).toHaveBeenCalledWith(
      'c1',
      'knowledgeRelationChanged',
      expect.objectContaining({
        clientId: 'c1',
        sourceType: KnowledgeRelationSourceType.PAGE,
        sourceId: 'page-source',
      }),
    );
    expect(pageActivityRepo.save).toHaveBeenCalled();
    expect(knowledgeBoardRealtime.emitToClient).toHaveBeenCalledWith(
      'c1',
      'knowledgePageActivityCreated',
      expect.objectContaining({
        id: 'act-1',
        pageId: 'page-source',
        actionType: KnowledgeActionType.RELATION_ADDED,
      }),
    );
  });

  it('importCreateRelation persists when target is valid (no user request)', async () => {
    (service as any).getNodeOrThrow = jest.fn().mockResolvedValue({
      id: 'page-target',
      clientId: 'c1',
      nodeType: KnowledgeNodeType.PAGE,
    });
    relationRepo.save.mockResolvedValue({
      id: 'rel-1',
      clientId: 'c1',
      sourceType: KnowledgeRelationSourceType.PAGE,
      sourceId: 'page-source',
      targetType: KnowledgeRelationTargetType.PAGE,
      targetNodeId: 'page-target',
      targetTicketLongSha: null,
      createdAt: '2024-01-01T00:00:00Z',
    });
    pageActivityRepo.save.mockResolvedValue({
      id: 'act-1',
      pageId: 'page-source',
      occurredAt: '2024-01-01T00:00:00Z',
      actorType: KnowledgeActorType.SYSTEM,
      actorUserId: null,
      actionType: KnowledgeActionType.RELATION_ADDED,
      payload: {},
    });

    await service.importCreateRelation({
      clientId: 'c1',
      sourceType: KnowledgeRelationSourceType.PAGE,
      sourceId: 'page-source',
      targetType: KnowledgeRelationTargetType.PAGE,
      targetNodeId: 'page-target',
    });

    expect(ticketBoardRealtime.emitToClient).toHaveBeenCalledWith(
      'c1',
      'knowledgeRelationChanged',
      expect.objectContaining({
        clientId: 'c1',
        sourceType: KnowledgeRelationSourceType.PAGE,
        sourceId: 'page-source',
      }),
    );
    expect(knowledgeBoardRealtime.emitToClient).toHaveBeenCalledWith(
      'c1',
      'knowledgeRelationChanged',
      expect.objectContaining({
        clientId: 'c1',
        sourceType: KnowledgeRelationSourceType.PAGE,
        sourceId: 'page-source',
      }),
    );
    expect(pageActivityRepo.save).toHaveBeenCalled();
    expect(knowledgeBoardRealtime.emitToClient).toHaveBeenCalledWith(
      'c1',
      'knowledgePageActivityCreated',
      expect.objectContaining({
        id: 'act-1',
        pageId: 'page-source',
        actionType: KnowledgeActionType.RELATION_ADDED,
      }),
    );
  });

  it('deletes page-source relation and appends relation removed activity', async () => {
    (service as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
    relationRepo.findOne.mockResolvedValue({
      id: 'rel-2',
      clientId: 'c1',
      sourceType: KnowledgeRelationSourceType.PAGE,
      sourceId: 'page-source',
      targetType: KnowledgeRelationTargetType.TICKET,
      targetNodeId: null,
      targetTicketLongSha: 'abc'.padEnd(40, '0'),
      createdAt: '2024-01-01T00:00:00Z',
    });
    pageActivityRepo.save.mockResolvedValue({
      id: 'act-2',
      pageId: 'page-source',
      occurredAt: '2024-01-01T00:00:00Z',
      actorType: KnowledgeActorType.SYSTEM,
      actorUserId: null,
      actionType: KnowledgeActionType.RELATION_REMOVED,
      payload: {},
    });

    await service.deleteRelation('rel-2');

    expect(relationRepo.delete).toHaveBeenCalledWith('rel-2');
    expect(pageActivityRepo.save).toHaveBeenCalled();
    expect(knowledgeBoardRealtime.emitToClient).toHaveBeenCalledWith(
      'c1',
      'knowledgePageActivityCreated',
      expect.objectContaining({
        id: 'act-2',
        pageId: 'page-source',
        actionType: KnowledgeActionType.RELATION_REMOVED,
      }),
    );
  });

  it('maps activity rows with actor email in listPageActivity', async () => {
    (service as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
    (service as any).getNodeOrThrow = jest.fn().mockResolvedValue({
      id: 'page-1',
      clientId: 'c1',
      nodeType: KnowledgeNodeType.PAGE,
    });
    pageActivityRepo.find.mockResolvedValue([
      {
        id: 'act-3',
        pageId: 'page-1',
        occurredAt: '2024-01-01T00:00:00Z',
        actorType: KnowledgeActorType.HUMAN,
        actorUserId: 'u1',
        actionType: KnowledgeActionType.CREATED,
        payload: { title: 'Hello' },
      },
    ]);
    usersRepository.findById.mockResolvedValue({ email: 'actor@example.com' });

    const rows = await service.listPageActivity('page-1', 20, 0);

    expect(rows).toEqual([
      expect.objectContaining({
        id: 'act-3',
        pageId: 'page-1',
        actorEmail: 'actor@example.com',
        actionType: KnowledgeActionType.CREATED,
      }),
    ]);
    expect(pageActivityRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { pageId: 'page-1' },
        take: 20,
        skip: 0,
      }),
    );
  });

  it('clamps listPageActivity limit and offset', async () => {
    (service as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
    (service as any).getNodeOrThrow = jest.fn().mockResolvedValue({
      id: 'page-1',
      clientId: 'c1',
      nodeType: KnowledgeNodeType.PAGE,
    });
    pageActivityRepo.find.mockResolvedValue([]);

    await service.listPageActivity('page-1', 1_000_000, -3);

    expect(pageActivityRepo.find).toHaveBeenCalledWith(expect.objectContaining({ take: 500, skip: 0 }));
  });

  it('records agent page writes as AI actor with the agent, scoped to its workspace only', async () => {
    const writer = createAgentContentWriter('client-1', 'agent-1', 'task');

    // Other tests stub the access check on this shared instance: use the real one here.
    (service as any).assertClientAccess = (KnowledgeTreeService.prototype as any).assertClientAccess;
    (service as any).nextSortOrder = jest.fn().mockResolvedValue(0);
    nodeRepo.save.mockImplementation(async (row: any) => ({
      ...row,
      id: row.id ?? 'new-page',
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
    }));
    pageActivityRepo.save.mockImplementation(async (row: any) => ({ ...row, id: 'activity-1' }));

    await service.createNode({ clientId: 'client-1', nodeType: KnowledgeNodeType.PAGE, title: 'Runbook' }, writer);

    expect(pageActivityRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: KnowledgeActorType.AI,
        actorUserId: null,
        payload: { title: 'Runbook', agentId: 'agent-1', via: 'task' },
      }),
    );
    await expect(
      service.createNode({ clientId: 'client-2', nodeType: KnowledgeNodeType.PAGE, title: 'Elsewhere' }, writer),
    ).rejects.toThrow('Not found in this workspace');
  });

  describe('suggestNumberedTitle', () => {
    it('returns the original title when free', () => {
      expect(service.suggestNumberedTitle('Guide', ['Other'])).toBe('Guide');
    });

    it('appends (1) / (2) on collision', () => {
      expect(service.suggestNumberedTitle('Guide', ['Guide'])).toBe('Guide (1)');
      expect(service.suggestNumberedTitle('Guide', ['Guide', 'Guide (1)'])).toBe('Guide (2)');
    });
  });

  describe('uploadTextFiles', () => {
    it('rejects disallowed extensions and binary content', async () => {
      (service as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
      nodeRepo.find.mockResolvedValue([]);

      const result = await service.uploadTextFiles({
        clientId: 'client-1',
        files: [
          { filename: 'notes.pdf', content: 'x' },
          { filename: 'ok.md', content: 'hello\0world' },
        ],
      });

      expect(result.created).toHaveLength(0);
      expect(result.rejected).toEqual([
        expect.objectContaining({ filename: 'notes.pdf' }),
        expect.objectContaining({ filename: 'ok.md' }),
      ]);
    });

    it('creates a page from allowed text when no conflict', async () => {
      (service as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
      (service as any).assertValidParent = jest.fn().mockResolvedValue(undefined);
      (service as any).nextSortOrder = jest.fn().mockResolvedValue(0);
      nodeRepo.find.mockResolvedValue([]);
      nodeRepo.save.mockImplementation(async (row: any) => ({
        ...row,
        id: row.id ?? 'new-page',
        longSha: row.longSha ?? 'sha',
        createdAt: new Date('2024-01-01'),
        updatedAt: new Date('2024-01-01'),
      }));
      pageActivityRepo.save.mockImplementation(async (row: any) => row);

      const result = await service.uploadTextFiles({
        clientId: 'client-1',
        files: [{ filename: 'Guide.md', content: '# Hello' }],
      });

      expect(result.rejected).toHaveLength(0);
      expect(result.created).toHaveLength(1);
      expect(result.created[0].title).toBe('Guide');
      expect(result.created[0].content).toBe('# Hello');
      // Root upload: siblings are the nodes without a parent (TypeORM 1.x rejects a plain null condition).
      expect(nodeRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { clientId: 'client-1', parentId: IsNull() } }),
      );
    });

    it('numbers title when onConflict is number', async () => {
      (service as any).assertClientAccess = jest.fn().mockResolvedValue(undefined);
      (service as any).assertValidParent = jest.fn().mockResolvedValue(undefined);
      (service as any).nextSortOrder = jest.fn().mockResolvedValue(1);
      nodeRepo.find.mockResolvedValue([
        {
          id: 'existing',
          title: 'Guide',
          nodeType: KnowledgeNodeType.PAGE,
          parentId: null,
          clientId: 'client-1',
        },
      ]);
      nodeRepo.save.mockImplementation(async (row: any) => ({
        ...row,
        id: row.id ?? 'new-page',
        longSha: row.longSha ?? 'sha',
        createdAt: new Date('2024-01-01'),
        updatedAt: new Date('2024-01-01'),
      }));
      pageActivityRepo.save.mockImplementation(async (row: any) => row);

      const result = await service.uploadTextFiles({
        clientId: 'client-1',
        onConflict: 'number' as any,
        files: [{ filename: 'Guide.md', content: 'body' }],
      });

      expect(result.created[0].title).toBe('Guide (1)');
      expect(result.updated).toHaveLength(0);
    });
  });

  it('collects automation relation sections across ticket tree sources with full target depth', async () => {
    relationRepo.find
      .mockResolvedValueOnce([
        {
          targetType: KnowledgeRelationTargetType.TICKET,
          targetTicketLongSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
        {
          targetType: KnowledgeRelationTargetType.FOLDER,
          targetNodeId: 'folder-1',
        },
      ])
      .mockResolvedValueOnce([
        {
          targetType: KnowledgeRelationTargetType.PAGE,
          targetNodeId: 'page-child',
        },
      ]);
    ticketsService.getPrototypePromptByClientSha.mockResolvedValue({
      prompt: '- [related] Related ticket (todo, medium)\n  Content:\n  Nested work\n',
    });
    nodeRepo.findOne
      .mockResolvedValueOnce({ id: 'folder-1', clientId: 'c1', nodeType: KnowledgeNodeType.FOLDER })
      .mockResolvedValueOnce({
        id: 'page-child',
        clientId: 'c1',
        nodeType: KnowledgeNodeType.PAGE,
        title: 'Child page',
        content: 'From subtask relation',
      });
    (service as any).collectSubtreePages = jest.fn().mockResolvedValue([
      { id: 'page-a', title: 'Folder page A', content: 'A' },
      { id: 'page-b', title: 'Folder page B', content: 'B' },
    ]);

    const sections = await service.collectAutomationRelationPromptSections(
      'c1',
      ['ticket-root', 'ticket-child'],
      ['bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'],
    );

    expect(ticketsService.getPrototypePromptByClientSha).toHaveBeenCalledWith(
      'c1',
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    );
    expect(sections.some((s) => s.includes('Related ticket'))).toBe(true);
    expect(sections.some((s) => s.includes('Folder page A'))).toBe(true);
    expect(sections.some((s) => s.includes('Folder page B'))).toBe(true);
    expect(sections.some((s) => s.includes('Child page'))).toBe(true);
  });

  it('skips related tickets already covered by the automation ticket tree SHAs', async () => {
    relationRepo.find.mockResolvedValue([
      {
        targetType: KnowledgeRelationTargetType.TICKET,
        targetTicketLongSha: 'cccccccccccccccccccccccccccccccccccccccc',
      },
    ]);

    const sections = await service.collectAutomationRelationPromptSections(
      'c1',
      ['ticket-root'],
      ['cccccccccccccccccccccccccccccccccccccccc'],
    );

    expect(sections).toEqual([]);
    expect(ticketsService.getPrototypePromptByClientSha).not.toHaveBeenCalled();
  });

  it('applies auto-enrich section budget to automation relation prompts', async () => {
    const previousSections = process.env.AUTO_ENRICH_MAX_SECTIONS;
    const previousChars = process.env.AUTO_ENRICH_MAX_CHARS;

    process.env.AUTO_ENRICH_MAX_SECTIONS = '1';
    process.env.AUTO_ENRICH_MAX_CHARS = '12000';
    relationRepo.find.mockResolvedValue([
      {
        targetType: KnowledgeRelationTargetType.PAGE,
        targetNodeId: 'page-1',
      },
      {
        targetType: KnowledgeRelationTargetType.PAGE,
        targetNodeId: 'page-2',
      },
    ]);
    nodeRepo.findOne
      .mockResolvedValueOnce({
        id: 'page-1',
        clientId: 'c1',
        nodeType: KnowledgeNodeType.PAGE,
        title: 'P1',
        content: 'one',
      })
      .mockResolvedValueOnce({
        id: 'page-2',
        clientId: 'c1',
        nodeType: KnowledgeNodeType.PAGE,
        title: 'P2',
        content: 'two',
      });

    try {
      const sections = await service.collectAutomationRelationPromptSections('c1', ['ticket-root']);

      expect(sections).toHaveLength(1);
      expect(sections[0]).toContain('P1');
    } finally {
      if (previousSections === undefined) {
        delete process.env.AUTO_ENRICH_MAX_SECTIONS;
      } else {
        process.env.AUTO_ENRICH_MAX_SECTIONS = previousSections;
      }

      if (previousChars === undefined) {
        delete process.env.AUTO_ENRICH_MAX_CHARS;
      } else {
        process.env.AUTO_ENRICH_MAX_CHARS = previousChars;
      }
    }
  });

  describe('workspace access for prompt context lookups', () => {
    const page = { id: 'page-1', clientId: 'c1', nodeType: KnowledgeNodeType.PAGE, title: 'Auth', content: 'Body' };
    const accessClientsRepository = { findById: jest.fn().mockResolvedValue({ id: 'c1', userId: 'owner' }) };
    const accessClientUsersRepository = { findUserClientAccess: jest.fn().mockResolvedValue(null) };
    const scoped = new KnowledgeTreeService(
      nodeRepo,
      relationRepo,
      pageActivityRepo,
      attachmentRepo,
      accessClientsRepository as never,
      accessClientUsersRepository as never,
      usersRepository,
      ticketsService,
      ticketBoardRealtime,
      knowledgeBoardRealtime,
      knowledgeEmbeddingIndexService,
      searchIndex,
      externalImportSyncMarkerService as ExternalImportSyncMarkerService,
    );
    const byPrefix = () => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(page),
    });

    beforeEach(() => {
      nodeRepo.createQueryBuilder.mockImplementation(byPrefix);
      nodeRepo.findOne.mockResolvedValue(page);
      accessClientUsersRepository.findUserClientAccess.mockResolvedValue(null);
    });

    it('denies lookups without a caller identity', async () => {
      await expect(scoped.collectPromptContextsByHashes('c1', ['abcd1234'])).rejects.toBeInstanceOf(ForbiddenException);
      await expect(scoped.findNodeBySha('c1', 'abcd1234')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('denies users without access to the workspace', async () => {
      const outsider = { user: { id: 'outsider', roles: ['user'] } } as never;

      await expect(scoped.collectPromptContextsByHashes('c1', ['abcd1234'], outsider)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('allows global admins and workspace members', async () => {
      const admin = { user: { id: 'admin-1', roles: ['admin'] } } as never;
      const member = { user: { id: 'member-1', roles: ['user'] } } as never;

      await expect(scoped.collectPromptContextsByHashes('c1', ['abcd1234'], admin)).resolves.toEqual({
        promptSections: ['Knowledge Page: Auth\nBody'],
      });

      accessClientUsersRepository.findUserClientAccess.mockResolvedValue({ role: 'member' });
      await expect(scoped.findNodeBySha('c1', 'abcd1234', member)).resolves.toMatchObject({ id: 'page-1' });
    });

    it('does not let PAT tokens inherit global admin access', async () => {
      const patAdmin = { user: { id: 'admin-1', roles: ['admin'], amr: ['pat'] } } as never;

      await expect(scoped.collectPromptContextsByHashes('c1', ['abcd1234'], patAdmin)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('offers a workspace-scoped internal variant for system callers', async () => {
      const qb = byPrefix();

      nodeRepo.createQueryBuilder.mockReturnValue(qb);

      await expect(scoped.collectPromptContextsByHashesInternal('c1', ['abcd1234'])).resolves.toEqual({
        promptSections: ['Knowledge Page: Auth\nBody'],
      });
      expect(qb.where).toHaveBeenCalledWith('n.client_id = :clientId', { clientId: 'c1' });
      expect(accessClientsRepository.findById).not.toHaveBeenCalled();
    });
  });
});
