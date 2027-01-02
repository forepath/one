/** One record as the search index stores it. Only these fields can be found. */
export interface SearchDocument {
  id: string;
  entityType: string;
  clientId?: string | null;
  clientIds?: string[];
  /** Belongs to no workspace. */
  instanceScoped?: boolean;
  statisticsClientId?: string | null;
  title?: string | null;
  name?: string | null;
  description?: string | null;
  content?: string | null;
  status?: string | null;
  priority?: string | null;
  pattern?: string | null;
  filterType?: string | null;
  filterDisplayName?: string | null;
  filterReason?: string | null;
  direction?: string | null;
  interactionKind?: string | null;
  entityEventType?: string | null;
  originalEntityId?: string | null;
  label?: string | null;
  baseUrl?: string | null;
  accountEmail?: string | null;
  provider?: string | null;
  importKind?: string | null;
  agentType?: string | null;
  variable?: string | null;
  agentId?: string | null;
  role?: string | null;
  host?: string | null;
  decision?: string | null;
  kind?: string | null;
  rule?: string | null;
  wordCount?: number | null;
  charCount?: number | null;
  updatedAt?: string | null;
  createdAt?: string | null;
  searchableText?: string | null;
}

export interface SearchIdsParams {
  entityType: string;
  query: string;
  /** Workspaces that the user may see. Without any, nothing is found unless `instanceScoped` is set. */
  clientIds?: string | string[] | null;
  /** For records that belong to no workspace. */
  instanceScoped?: boolean;
  additionalFilters?: Record<string, string | string[] | number | boolean | null | undefined>;
  limit?: number;
  offset?: number;
}

export interface SearchIdsResult {
  ids: string[];
  total: number;
}

/** Records for the search index. The index is filled from here when an administrator builds it again. */
export interface SearchRecordsProvider {
  /** Part of the name of the index, so it never changes. */
  readonly entityType: string;
  /** In a fixed order. Fewer documents than `limit` mean that there are no more. */
  listDocuments(offset: number, limit: number): Promise<SearchDocument[]>;
}

export interface SearchIndexApi {
  isEnabled(): boolean;
  searchIds(params: SearchIdsParams): Promise<SearchIdsResult>;
  /** Problems are written to the log. The next run of the job repairs the index. */
  bulkUpsertSafe(entityType: string, documents: SearchDocument[]): Promise<void>;
  deleteSafe(entityType: string, id: string): Promise<void>;
}
