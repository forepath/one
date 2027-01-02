import type { KNOWLEDGE_EVENTS } from './knowledge-events.constants';

export type KnowledgeEventType = (typeof KNOWLEDGE_EVENTS)[number];

export interface KnowledgeNodeRecord {
  id: string;
  clientId: string;
  nodeType: string;
  title: string;
  parentId?: string | null;
  sortOrder?: number | null;
  longSha?: string | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
}
