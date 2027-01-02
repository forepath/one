import type { Type } from '@nestjs/common';

export interface SearchReindexPayload {
  tenantId: string;
  entityType: string;
  offset?: number;
  limit?: number;
}

export interface SearchSyncPayload {
  tenantId: string;
  entityType: string;
  id: string;
  action: 'upsert' | 'delete';
  document?: Record<string, unknown>;
}

/** Tells others about the work on the index. */
export interface SearchNotices {
  reindexStarted(tenantId: string, entityTypes: string[]): void;
  /** All pages are on their way. */
  reindexCompleted(tenantId: string, entityTypes: string[]): void;
  reindexFailed(tenantId: string, message: string): void;
  documentSyncFailed(payload: SearchSyncPayload, message: string): void;
}

export interface SearchIndexAreaOptions {
  /** Fields of the documents for OpenSearch. */
  mappings: Record<string, unknown>;
  /** For applications with tenants: the one of the request. Every search is then limited to a tenant. */
  tenantId?: () => string;
  /** Rebuilds the index with the jobs of this area. It takes the interval from the setting `SEARCH_REINDEX_INTERVAL`. */
  reindex?: { notices: Type<SearchNotices> };
}
