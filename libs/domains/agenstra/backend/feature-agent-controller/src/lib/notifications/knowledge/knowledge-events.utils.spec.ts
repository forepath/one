import { toKnowledgeNodeEvent, toKnowledgeRelationEvent } from './knowledge-events.utils';

describe('events of the knowledge', () => {
  it('describe a page without its content', () => {
    const event = toKnowledgeNodeEvent({
      id: 'node-1',
      clientId: 'client-1',
      nodeType: 'page',
      title: 'Runbook',
      parentId: 'folder-1',
      sortOrder: 2,
      longSha: 'abc',
      content: 'never',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
    } as never);

    expect(event).toEqual({
      clientId: 'client-1',
      data: {
        id: 'node-1',
        clientId: 'client-1',
        nodeType: 'page',
        title: 'Runbook',
        parentId: 'folder-1',
        sortOrder: 2,
        longSha: 'abc',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: null,
      },
    });
  });

  it.each([
    ['a page', { targetNodeId: 'node-2', targetTicketLongSha: null }, 'node-2'],
    ['a ticket', { targetNodeId: null, targetTicketLongSha: 'sha-1' }, 'sha-1'],
    ['nothing', {}, null],
  ])('name %s as the target of a relation', (_label, target, targetId) => {
    const relation = { id: 'rel-1', clientId: 'client-1', sourceType: 'page', sourceId: 'node-1', targetType: 'x' };

    expect(toKnowledgeRelationEvent({ ...relation, ...target } as never)).toEqual({
      clientId: 'client-1',
      data: { ...relation, targetId },
    });
  });
});
