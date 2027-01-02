import { joinSearchable, type SearchDocument, toSearchDate } from '@forepath/agenstra/backend/util-contributor-host';
import { isOpencodeModelStatus } from '@forepath/agenstra/shared/util-opencode-providers';

import { OPENCODE_PROVIDERS_SEARCH_TYPE } from '../constants/opencode-providers.constants';
import type { OpencodeProviderDto, OpencodeProviderModelDto } from '../dto/opencode-providers.dto';
import type { OpencodeProviderEntity } from '../entities/opencode-provider.entity';
import type { ModelsDevProviderEntry } from '../types/opencode-catalog.types';

/** `null` without an id. */
export function toProviderFromCatalog(entry: ModelsDevProviderEntry): OpencodeProviderDto | null {
  if (!entry || typeof entry.id !== 'string' || !entry.id.trim()) {
    return null;
  }

  const id = entry.id.trim();
  const dto: OpencodeProviderDto = {
    id,
    name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : id,
    env: Array.isArray(entry.env)
      ? entry.env.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
      : [],
    models: readCatalogModels(entry.models),
  };

  if (typeof entry.npm === 'string' && entry.npm.trim()) {
    dto.npm = entry.npm.trim();
  }

  if (typeof entry.api === 'string' && entry.api.trim()) {
    dto.api = entry.api.trim();
  }

  return dto;
}

export function toProviderDto(row: OpencodeProviderEntity): OpencodeProviderDto {
  const dto: OpencodeProviderDto = {
    id: row.id,
    name: row.name,
    env: Array.isArray(row.env) ? row.env : [],
    models: readStoredModels(row.models),
  };

  if (row.npm) {
    dto.npm = row.npm;
  }

  if (row.api) {
    dto.api = row.api;
  }

  return dto;
}

export function toProviderSearchDocument(provider: OpencodeProviderEntity): SearchDocument {
  const models = Array.isArray(provider.models) ? provider.models : [];
  const texts = (values: unknown[]): string[] =>
    values.filter((value): value is string => typeof value === 'string' && value.length > 0);

  return {
    id: provider.id,
    entityType: OPENCODE_PROVIDERS_SEARCH_TYPE,
    instanceScoped: true,
    name: provider.name,
    provider: provider.npm ?? null,
    label: provider.api ?? null,
    createdAt: toSearchDate(provider.createdAt),
    updatedAt: toSearchDate(provider.updatedAt),
    searchableText: joinSearchable([
      provider.id,
      provider.name,
      provider.npm,
      provider.api,
      ...(provider.env ?? []),
      ...texts(models.map((model) => model?.id)),
      ...texts(models.map((model) => model?.name)),
    ]),
  };
}

function readCatalogModels(raw: unknown): OpencodeProviderModelDto[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return [];
  }

  const models: OpencodeProviderModelDto[] = [];

  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const modelId =
      value && typeof value === 'object' && !Array.isArray(value) && typeof (value as { id?: unknown }).id === 'string'
        ? String((value as { id: string }).id).trim()
        : key.trim();

    if (!modelId) {
      continue;
    }

    const modelName =
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      typeof (value as { name?: unknown }).name === 'string'
        ? String((value as { name: string }).name).trim()
        : modelId;
    const status =
      value && typeof value === 'object' && !Array.isArray(value) ? (value as { status?: unknown }).status : undefined;

    models.push({
      id: modelId,
      name: modelName || modelId,
      ...(isOpencodeModelStatus(status) ? { status } : {}),
    });
  }

  models.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return models;
}

function readStoredModels(raw: unknown): OpencodeProviderModelDto[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const models: OpencodeProviderModelDto[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }

    const id = typeof (item as { id?: unknown }).id === 'string' ? (item as { id: string }).id.trim() : '';

    if (!id) {
      continue;
    }

    const name =
      typeof (item as { name?: unknown }).name === 'string' && (item as { name: string }).name.trim()
        ? (item as { name: string }).name.trim()
        : id;
    const status = (item as { status?: unknown }).status;

    models.push({ id, name, ...(isOpencodeModelStatus(status) ? { status } : {}) });
  }

  return models;
}
