import type {
  SearchDocument,
  SearchIdsParams,
  SearchIdsResult,
} from '@forepath/agenstra/backend/util-contributor-host';

/** Records of the agent controller itself. */
export const AGENSTRA_SEARCH_ENTITY_TYPES = [
  'clients',
  'agents',
  'tickets',
  'knowledge-nodes',
  'egress-events',
  'chat-io',
  'filter-drops',
  'filter-flags',
  'entity-events',
  'atlassian-connections',
  'import-configs',
  'environments',
  'users',
  'deployment-connections',
  'deployment-workflows',
  'deployment-runs',
] as const;

export type AgenstraSearchEntityType = (typeof AGENSTRA_SEARCH_ENTITY_TYPES)[number];

/** Records of contributors have names of their own, see `searchRecords` in the host API. */
export type AgenstraSearchDocument = SearchDocument;

export type AgenstraSearchIdsParams = SearchIdsParams;

export type AgenstraSearchIdsResult = SearchIdsResult;

export interface AgenstraReindexBatchResult {
  indexed: number;
  hasMore: boolean;
}

export const AGENSTRA_SEARCH_TEXT_FIELDS = [
  'searchableText',
  'title',
  'name',
  'description',
  'content',
  'status',
  'priority',
  'pattern',
  'filterType',
  'filterDisplayName',
  'filterReason',
  'direction',
  'interactionKind',
  'entityEventType',
  'originalEntityId',
  'label',
  'baseUrl',
  'accountEmail',
  'provider',
  'importKind',
  'agentType',
  'variable',
  'agentId',
  'role',
  'host',
  'decision',
  'kind',
  'rule',
  'id',
] as const;

export const AGENSTRA_SEARCH_INDEX_MAPPINGS: Record<string, unknown> = {
  properties: {
    id: { type: 'keyword' },
    entityType: { type: 'keyword' },
    clientId: { type: 'keyword' },
    clientIds: { type: 'keyword' },
    instanceScoped: { type: 'boolean' },
    statisticsClientId: { type: 'keyword' },
    agentId: { type: 'keyword' },
    originalEntityId: { type: 'keyword' },
    status: { type: 'keyword' },
    priority: { type: 'keyword' },
    direction: { type: 'keyword' },
    interactionKind: { type: 'keyword' },
    filterType: { type: 'keyword' },
    entityEventType: { type: 'keyword' },
    provider: { type: 'keyword' },
    importKind: { type: 'keyword' },
    agentType: { type: 'keyword' },
    role: { type: 'keyword' },
    decision: { type: 'keyword' },
    kind: { type: 'keyword' },
    rule: { type: 'keyword' },
    host: { type: 'text' },
    title: { type: 'text' },
    name: { type: 'text' },
    description: { type: 'text' },
    content: { type: 'text' },
    pattern: { type: 'text' },
    filterDisplayName: { type: 'text' },
    filterReason: { type: 'text' },
    label: { type: 'text' },
    baseUrl: { type: 'text' },
    accountEmail: { type: 'text' },
    variable: { type: 'text' },
    searchableText: { type: 'text' },
    wordCount: { type: 'integer' },
    charCount: { type: 'integer' },
    createdAt: { type: 'date' },
    updatedAt: { type: 'date' },
  },
};
