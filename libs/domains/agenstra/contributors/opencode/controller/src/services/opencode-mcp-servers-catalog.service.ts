import {
  findSearchIds,
  hydrateBySearchIds,
  SEARCH_INDEX,
  type SearchIndexApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';

import {
  OPENCODE_MCP_REGISTRY_BASE_URL,
  OPENCODE_MCP_SERVERS_PAGE_LIMIT,
  OPENCODE_MCP_SERVERS_SEARCH_TYPE,
} from '../constants/opencode-mcp-servers.constants';
import { OPENCODE_SETTINGS } from '../constants/opencode.settings';
import { OpencodeMcpServerDto, OpencodeMcpServersListDto } from '../dto/opencode-mcp-servers.dto';
import type { OpencodeMcpServerEntity } from '../entities/opencode-mcp-server.entity';
import { OpencodeMcpServersRepository } from '../repositories/opencode-mcp-servers.repository';
import type {
  OpencodeCatalogListParams,
  OpencodeCatalogPage,
  OpencodeMcpServersRefreshResult,
  RegistryServerList,
} from '../types/opencode-catalog.types';
import {
  toMcpServerDto,
  toMcpServerFromRegistry,
  toMcpServerSearchDocument,
} from '../utils/opencode-mcp-servers.utils';

/**
 * DB-backed catalog of MCP servers sourced from the official MCP Registry.
 */
@Injectable()
export class OpencodeMcpServersCatalogService {
  private readonly logger = new Logger(OpencodeMcpServersCatalogService.name);

  constructor(
    private readonly servers: OpencodeMcpServersRepository,
    @Inject(SEARCH_INDEX) private readonly searchIndex: SearchIndexApi,
  ) {}

  async count(): Promise<number> {
    return await this.servers.count();
  }

  async isEmpty(): Promise<boolean> {
    return (await this.count()) === 0;
  }

  async listServers(params: OpencodeCatalogListParams): Promise<OpencodeMcpServersListDto> {
    const { items, total } = (await this.searchByIndex(params)) ?? (await this.servers.listPage(params));

    return { servers: items.map((row) => toMcpServerDto(row)), total, limit: params.limit, offset: params.offset };
  }

  async getServerOrThrow(name: string): Promise<OpencodeMcpServerDto> {
    const trimmed = name.trim();

    if (!trimmed) {
      throw new NotFoundException('MCP server not found');
    }

    const row = await this.servers.findByName(trimmed);

    if (!row) {
      throw new NotFoundException('MCP server not found');
    }

    return toMcpServerDto(row);
  }

  /** Batch lookup by reverse-DNS registry names (missing names are omitted). */
  async listServersByNames(names: readonly string[]): Promise<OpencodeMcpServerDto[]> {
    const normalized = [...new Set(names.map((name) => name.trim()).filter((name) => name.length > 0))];

    if (normalized.length === 0) {
      return [];
    }

    const rows = await this.servers.listByNames(normalized);

    return rows.map((row) => toMcpServerDto(row));
  }

  /**
   * Walks all cursor pages of the official registry latest-servers list,
   * then upserts and removes stale names. Does not delete on mid-walk failure.
   */
  async refreshFromOfficialRegistry(): Promise<OpencodeMcpServersRefreshResult> {
    const mapped = await this.fetchAllLatestServers();

    if (mapped.servers.length === 0) {
      throw new Error(`MCP registry at ${mapped.baseUrl} returned no valid servers after ${mapped.pages} page(s)`);
    }

    const now = new Date();
    const rows = mapped.servers.map((server) =>
      this.servers.create({
        name: server.name,
        title: server.title,
        description: server.description,
        version: server.version,
        status: server.status,
        websiteUrl: server.websiteUrl ?? null,
        packages: server.packages,
        remotes: server.remotes,
        repository: server.repository ?? null,
        publishedAt: server.publishedAt ? new Date(server.publishedAt) : null,
        registryUpdatedAt: server.registryUpdatedAt ? new Date(server.registryUpdatedAt) : null,
        updatedAt: now,
      }),
    );

    await this.servers.upsert(rows);

    void this.searchIndex.bulkUpsertSafe(
      OPENCODE_MCP_SERVERS_SEARCH_TYPE,
      rows.map((row) => toMcpServerSearchDocument(row)),
    );

    const keepNames = new Set(mapped.servers.map((server) => server.name));
    const staleNames = (await this.servers.listNames()).filter((name) => !keepNames.has(name));
    const removed = await this.servers.deleteByNames(staleNames);

    for (const name of staleNames) {
      void this.searchIndex.deleteSafe(OPENCODE_MCP_SERVERS_SEARCH_TYPE, name);
    }

    this.logger.log(
      `Refreshed OpenCode MCP servers catalog: upserted=${mapped.servers.length} removed=${removed} pages=${mapped.pages}`,
    );

    return { upserted: mapped.servers.length, removed, pages: mapped.pages };
  }

  /**
   * Fetches every page via opaque `metadata.nextCursor` until exhausted.
   */
  async fetchAllLatestServers(): Promise<{
    servers: OpencodeMcpServerDto[];
    pages: number;
    baseUrl: string;
  }> {
    const baseUrl = (OPENCODE_SETTINGS.values.mcpRegistryUrl ?? OPENCODE_MCP_REGISTRY_BASE_URL).replace(/\/+$/, '');
    const limit = OPENCODE_MCP_SERVERS_PAGE_LIMIT;
    const byName = new Map<string, OpencodeMcpServerDto>();
    let cursor: string | undefined;
    let pages = 0;

    // Full catalog sync — never stop after the first page.
    for (;;) {
      const url = new URL(`${baseUrl}/v0.1/servers`);

      url.searchParams.set('version', 'latest');
      url.searchParams.set('limit', String(limit));

      if (cursor) {
        url.searchParams.set('cursor', cursor);
      }

      const response = await fetch(url.toString());

      if (!response.ok) {
        throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
      }

      const payload = (await response.json()) as RegistryServerList;

      pages += 1;

      const pageServers = Array.isArray(payload.servers) ? payload.servers : [];

      for (const item of pageServers) {
        const mapped = toMcpServerFromRegistry(item);

        if (mapped) {
          byName.set(mapped.name, mapped);
        }
      }

      const nextCursor = typeof payload.metadata?.nextCursor === 'string' ? payload.metadata.nextCursor.trim() : '';

      if (!nextCursor) {
        break;
      }

      cursor = nextCursor;
    }

    return {
      servers: [...byName.values()].sort((a, b) => a.title.localeCompare(b.title) || a.name.localeCompare(b.name)),
      pages,
      baseUrl,
    };
  }

  /** `null` when the database has to be searched instead. */
  private async searchByIndex({
    search,
    limit,
    offset,
  }: OpencodeCatalogListParams): Promise<OpencodeCatalogPage<OpencodeMcpServerEntity> | null> {
    const lookup = await findSearchIds(
      this.searchIndex,
      { entityType: OPENCODE_MCP_SERVERS_SEARCH_TYPE, query: search, instanceScoped: true, limit, offset },
      this.logger,
    );

    return await hydrateBySearchIds(
      lookup,
      (names) => this.servers.listByNames(names),
      (row) => row.name,
    );
  }
}
