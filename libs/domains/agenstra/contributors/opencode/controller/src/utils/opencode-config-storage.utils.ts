import {
  applySecretsPatch,
  composeLayerOverlay,
  type HeredityParentLayer,
  type JsonObject,
  migrateConfigV1ToV2,
  normalizeStoredLocks,
} from '@forepath/agenstra/shared/util-opencode-config';

import type { OpencodeConfigResponseDto, UpsertOpencodeConfigDto } from '../dto/opencode-config.dto';
import type { StoredOpencodeLayer } from '../types/opencode-config.types';

/** Secrets of a row. Broken or missing texts count as none. */
export function parseStoredSecrets(raw: string | null | undefined): Record<string, string> {
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    );
  } catch {
    return {};
  }
}

/** Text for the row after a change, `null` without any secret, and `undefined` when nothing was sent. */
export function patchStoredSecrets(
  currentRaw: string | null | undefined,
  patch: Record<string, string> | null | undefined,
): string | null | undefined {
  if (patch === undefined) {
    return undefined;
  }

  const next = applySecretsPatch(parseStoredSecrets(currentRaw), patch) ?? {};

  return Object.keys(next).length ? JSON.stringify(next) : null;
}

/** Old rows can still have the keys of the first version. */
export function readStoredOverlay(value: Record<string, unknown> | null | undefined): JsonObject {
  return migrateConfigV1ToV2((value as JsonObject) ?? {});
}

export function composeStoredLayer(
  config: Record<string, unknown> | null | undefined,
  overrides: Record<string, unknown> | null | undefined,
): JsonObject {
  return composeLayerOverlay(readStoredOverlay(config), readStoredOverlay(overrides));
}

export function toHeredityParent(row: StoredOpencodeLayer | null | undefined): HeredityParentLayer {
  return { overlay: composeStoredLayer(row?.config, row?.overrides), locks: normalizeStoredLocks(row?.locks) };
}

export function toConfigResponse(row: StoredOpencodeLayer | null | undefined): OpencodeConfigResponseDto {
  return {
    config: readStoredOverlay(row?.config),
    overrides: readStoredOverlay(row?.overrides),
    locks: normalizeStoredLocks(row?.locks),
    secretKeys: Object.keys(parseStoredSecrets(row?.secrets)),
    updatedAt: row?.updatedAt,
  };
}

/** Takes over what was sent. Missing parts stay as they are. */
export function applyConfigUpsert(row: StoredOpencodeLayer, dto: UpsertOpencodeConfigDto): void {
  if (dto.config !== undefined) {
    row.config = dto.config ?? {};
  }

  if (dto.overrides !== undefined) {
    row.overrides = dto.overrides ?? {};
  }

  if (dto.locks !== undefined) {
    row.locks = normalizeStoredLocks(dto.locks);
  }

  const secrets = patchStoredSecrets(row.secrets, dto.secrets);

  if (secrets !== undefined) {
    row.secrets = secrets;
  }
}
