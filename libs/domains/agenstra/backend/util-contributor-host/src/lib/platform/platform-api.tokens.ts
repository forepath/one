import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { AtlassianConnectionsApi, ImportMarkersApi, KnowledgeTreeApi, TicketsApi } from './platform-api.types';

/** What contributors can inject from the agent controller: `@Inject(TICKETS) private readonly tickets: TicketsApi`. */
export const TICKETS = areaToken<TicketsApi>('agenstra', 'tickets');
export const KNOWLEDGE_TREE = areaToken<KnowledgeTreeApi>('agenstra', 'knowledge-tree');
export const IMPORT_MARKERS = areaToken<ImportMarkersApi>('agenstra', 'import-markers');
export const ATLASSIAN_CONNECTIONS = areaToken<AtlassianConnectionsApi>('agenstra', 'atlassian-connections');
