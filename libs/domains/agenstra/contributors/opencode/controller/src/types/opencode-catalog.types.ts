export interface OpencodeCatalogListParams {
  search?: string;
  limit: number;
  offset: number;
}

export interface OpencodeCatalogPage<T> {
  items: T[];
  total: number;
}

export interface OpencodeProvidersRefreshResult {
  upserted: number;
  removed: number;
}

export interface OpencodeMcpServersRefreshResult extends OpencodeProvidersRefreshResult {
  pages: number;
}

/** One provider as models.dev delivers it. Nothing of it can be relied on. */
export interface ModelsDevProviderEntry {
  id?: unknown;
  name?: unknown;
  env?: unknown;
  npm?: unknown;
  api?: unknown;
  models?: unknown;
}

/** Answers of the registry for MCP servers. Nothing of them can be relied on. */
export interface RegistryServerDetail {
  name?: unknown;
  title?: unknown;
  description?: unknown;
  version?: unknown;
  websiteUrl?: unknown;
  packages?: unknown;
  remotes?: unknown;
  repository?: unknown;
}

export interface RegistryOfficialMeta {
  status?: unknown;
  publishedAt?: unknown;
  updatedAt?: unknown;
  isLatest?: unknown;
}

export interface RegistryServerResponse {
  server?: RegistryServerDetail;
  _meta?: {
    'io.modelcontextprotocol.registry/official'?: RegistryOfficialMeta;
  };
}

export interface RegistryServerList {
  servers?: RegistryServerResponse[];
  metadata?: {
    nextCursor?: unknown;
    count?: unknown;
  };
}
