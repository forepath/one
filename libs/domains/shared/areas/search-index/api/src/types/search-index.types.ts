/** What the index keeps about one record. Secrets and free customer data never belong into it. */
export interface SearchDocument {
  id: string;
}

export interface SearchIdsResult {
  /** Best hits first. */
  ids: string[];
  total: number;
}

/** `null`: the index is switched off or does not answer. The caller then asks the database. */
export type SearchIdsLookup = SearchIdsResult | null;

export type SearchFilters = Record<string, string | string[] | number | boolean | null | undefined>;

export interface SearchIdsOptions {
  /** Only for applications with tenants. Without it, the tenant of the request. */
  tenantId?: string;
  limit?: number;
  offset?: number;
  extraFilters?: SearchFilters;
  /** Fields of the document that are searched. Without them, those of the source. */
  fields?: readonly string[];
}

/** One kind of record, and where the words of a search are looked up. */
export interface SearchKind {
  entityType: string;
  /** Fields of the document, in the order of the conditions in SQL. */
  fields: readonly string[];
  /** The same fields in the database, for lists while the index does not answer. */
  columns?: Readonly<Record<string, (alias: string) => string>>;
}

export interface SearchPage {
  offset: number;
  limit: number;
  /** Empty in applications without tenants. */
  tenantId: string;
}

/** Brings the records of one kind into the index. */
export interface SearchIndexSource {
  kind: SearchKind;
  /** A full page means that there are more. */
  listDocuments(page: SearchPage): Promise<readonly SearchDocument[]>;
  /** Adds what whoever changed the record does not know. */
  complete?(document: SearchDocument): Promise<SearchDocument>;
}

export interface SearchSourcesApi {
  /** In the order in which the index is rebuilt. */
  listSources(): readonly SearchIndexSource[];
}

export interface ReindexedPage {
  processed: number;
  hasMore: boolean;
}

/** Copy of records for the search. It only proposes ids: whoever asks reads the records with the rights of the user. */
export interface SearchIndexApi {
  isEnabled(): boolean;
  upsert(entityType: string, document: SearchDocument): Promise<void>;
  bulkUpsert(entityType: string, documents: readonly SearchDocument[]): Promise<void>;
  delete(entityType: string, id: string): Promise<void>;
  /** Without waiting. A failure is only logged, the next rebuild makes up for it. */
  scheduleUpsert(entityType: string, document: SearchDocument): void;
  scheduleDelete(entityType: string, id: string): void;
  searchIds(entityType: string, query: string, options?: SearchIdsOptions): Promise<SearchIdsLookup>;
  /** Like `searchIds`, but a failure reaches the caller. Finds nothing while the index is switched off. */
  searchIdsOrThrow(entityType: string, query: string, options?: SearchIdsOptions): Promise<SearchIdsResult>;
  /** Writes one page of the source into the index again. */
  reindexPage(entityType: string, offset: number, limit?: number): Promise<ReindexedPage>;
}
