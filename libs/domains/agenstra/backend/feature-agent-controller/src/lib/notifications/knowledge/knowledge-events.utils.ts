import { type AgenstraEvent, toEventDate } from '@agenstra/notifications-api';

import type { KnowledgeRelationEntity } from '../../entities/knowledge-relation.entity';

import type { KnowledgeNodeRecord } from './knowledge-events.types';

/** Folder or page, without its content. */
export const toKnowledgeNodeEvent = (node: KnowledgeNodeRecord): AgenstraEvent => ({
  clientId: node.clientId,
  data: {
    id: node.id,
    clientId: node.clientId,
    nodeType: node.nodeType,
    title: node.title,
    parentId: node.parentId ?? null,
    sortOrder: node.sortOrder ?? null,
    longSha: node.longSha ?? null,
    createdAt: toEventDate(node.createdAt),
    updatedAt: toEventDate(node.updatedAt),
  },
});

/** `targetId` is the id of a folder or page, or the SHA of a ticket. */
export const toKnowledgeRelationEvent = (relation: KnowledgeRelationEntity): AgenstraEvent => ({
  clientId: relation.clientId,
  data: {
    id: relation.id,
    clientId: relation.clientId,
    sourceType: relation.sourceType,
    sourceId: relation.sourceId,
    targetType: relation.targetType,
    targetId: relation.targetNodeId ?? relation.targetTicketLongSha ?? null,
  },
});
