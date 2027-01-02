import type { ConnectionAuthType } from '@forepath/agenstra/shared/util-opencode-config';

import type { ExternalImportMarkerType } from '../imports/constants/context-import.constants';

import type {
  KnowledgeRelationSourceType,
  KnowledgeRelationTargetType,
  TicketPriority,
  TicketStatus,
} from './constants/workspace-records.constants';

export interface ImportTicketInput {
  clientId: string;
  parentId: string | null;
  title: string;
  content: string | null;
  priority: TicketPriority;
  status: TicketStatus;
  /** Ticket of an earlier run, which is updated. */
  existingTicketId?: string | null;
}

export interface TicketsApi {
  importUpsertTicket(input: ImportTicketInput): Promise<{ id: string }>;
}

export interface ImportKnowledgePageInput {
  clientId: string;
  parentFolderId: string | null;
  title: string;
  content: string;
  /** Page of an earlier run, which is updated. */
  existingNodeId?: string | null;
}

export interface KnowledgeRelationInput {
  clientId: string;
  sourceType: KnowledgeRelationSourceType;
  sourceId: string;
  targetType: KnowledgeRelationTargetType;
  targetNodeId?: string;
}

export interface KnowledgeRelationRecord {
  targetType: KnowledgeRelationTargetType;
  targetNodeId?: string | null;
}

/** Folders and pages of the workspaces. */
export interface KnowledgeTreeApi {
  importUpsertKnowledgePage(input: ImportKnowledgePageInput): Promise<{ id: string }>;
  importListRelations(
    clientId: string,
    sourceType: KnowledgeRelationSourceType,
    sourceId: string,
  ): Promise<KnowledgeRelationRecord[]>;
  importCreateRelation(input: KnowledgeRelationInput): Promise<unknown>;
}

/** What an import has created from an item of the other system. */
export interface ImportMarkerRecord {
  /** Missing when the ticket was deleted here; then it is not imported again. */
  localTicketId?: string | null;
  /** Missing when the page was deleted here; then it is not imported again. */
  localKnowledgeNodeId?: string | null;
  contentHash?: string | null;
}

export interface ImportMarkerFields {
  localTicketId: string | null;
  localKnowledgeNodeId: string | null;
  contentHash: string;
  lastImportedAt: Date;
}

export interface ImportMarkersApi {
  findMarker(
    importConfigId: string,
    externalType: ExternalImportMarkerType,
    externalId: string,
  ): Promise<ImportMarkerRecord | null>;
  upsertMarkerFields(
    importConfigId: string,
    externalType: ExternalImportMarkerType,
    externalId: string,
    fields: ImportMarkerFields,
  ): Promise<unknown>;
}

/** Connection to a site of Atlassian with readable secrets. They never leave the controller. */
export interface AtlassianConnectionRecord {
  id: string;
  baseUrl: string;
  authType: ConnectionAuthType;
  accountEmail?: string | null;
  apiToken?: string | null;
  oauthClientId?: string | null;
  oauthClientSecret?: string | null;
  cloudId?: string | null;
  /** Last change by an administrator. */
  updatedAt: Date;
}

export interface AtlassianConnectionsApi {
  findEntity(id: string): Promise<AtlassianConnectionRecord | null>;
  /** Remembers the cloud id of the site. The connection counts as unchanged. */
  storeCloudId(connection: Pick<AtlassianConnectionRecord, 'id' | 'updatedAt'>, cloudId: string): Promise<void>;
}
