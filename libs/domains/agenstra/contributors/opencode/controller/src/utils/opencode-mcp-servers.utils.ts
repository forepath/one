import { joinSearchable, type SearchDocument, toSearchDate } from '@forepath/agenstra/backend/util-contributor-host';

import { OPENCODE_MCP_SERVERS_SEARCH_TYPE } from '../constants/opencode-mcp-servers.constants';
import type { OpencodeMcpServerDto } from '../dto/opencode-mcp-servers.dto';
import type { OpencodeMcpServerEntity } from '../entities/opencode-mcp-server.entity';
import type { RegistryServerResponse } from '../types/opencode-catalog.types';

/** Cut to the sizes of the columns. `null` for deleted servers and those without a name. */
export function toMcpServerFromRegistry(item: RegistryServerResponse): OpencodeMcpServerDto | null {
  const server = item?.server;

  if (!server || typeof server.name !== 'string' || !server.name.trim()) {
    return null;
  }

  const official = item._meta?.['io.modelcontextprotocol.registry/official'];
  const status =
    official && typeof official.status === 'string' && official.status.trim() ? official.status.trim() : 'active';

  if (status === 'deleted') {
    return null;
  }

  const name = server.name.trim().slice(0, 200);
  const titleRaw = typeof server.title === 'string' && server.title.trim() ? server.title.trim() : name;
  const title = titleRaw.slice(0, 256);
  const descriptionRaw =
    typeof server.description === 'string' && server.description.trim() ? server.description.trim() : title;
  const description = descriptionRaw.slice(0, 512);
  const versionRaw = typeof server.version === 'string' && server.version.trim() ? server.version.trim() : '0.0.0';
  const version = versionRaw.slice(0, 255);
  const dto: OpencodeMcpServerDto = {
    name,
    title,
    description,
    version,
    status: status.slice(0, 32),
    packages: Array.isArray(server.packages) ? server.packages : [],
    remotes: Array.isArray(server.remotes) ? server.remotes : [],
  };

  if (typeof server.websiteUrl === 'string' && server.websiteUrl.trim()) {
    dto.websiteUrl = server.websiteUrl.trim().slice(0, 1024);
  }

  if (server.repository && typeof server.repository === 'object' && !Array.isArray(server.repository)) {
    dto.repository = server.repository as Record<string, unknown>;
  }

  if (official && typeof official.publishedAt === 'string' && official.publishedAt.trim()) {
    dto.publishedAt = official.publishedAt.trim();
  }

  if (official && typeof official.updatedAt === 'string' && official.updatedAt.trim()) {
    dto.registryUpdatedAt = official.updatedAt.trim();
  }

  return dto;
}

export function toMcpServerDto(row: OpencodeMcpServerEntity): OpencodeMcpServerDto {
  const dto: OpencodeMcpServerDto = {
    name: row.name,
    title: row.title,
    description: row.description,
    version: row.version,
    status: row.status,
    packages: Array.isArray(row.packages) ? row.packages : [],
    remotes: Array.isArray(row.remotes) ? row.remotes : [],
  };

  if (row.websiteUrl) {
    dto.websiteUrl = row.websiteUrl;
  }

  if (row.repository) {
    dto.repository = row.repository;
  }

  if (row.publishedAt) {
    dto.publishedAt = row.publishedAt.toISOString();
  }

  if (row.registryUpdatedAt) {
    dto.registryUpdatedAt = row.registryUpdatedAt.toISOString();
  }

  return dto;
}

export function toMcpServerSearchDocument(server: OpencodeMcpServerEntity): SearchDocument {
  return {
    id: server.name,
    entityType: OPENCODE_MCP_SERVERS_SEARCH_TYPE,
    instanceScoped: true,
    name: server.name,
    title: server.title,
    description: server.description,
    status: server.status ?? null,
    createdAt: toSearchDate(server.createdAt),
    updatedAt: toSearchDate(server.updatedAt),
    searchableText: joinSearchable([
      server.name,
      server.title,
      server.description,
      server.version,
      server.status,
      server.websiteUrl,
    ]),
  };
}
