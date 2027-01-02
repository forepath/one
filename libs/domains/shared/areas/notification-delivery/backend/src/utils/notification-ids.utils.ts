import { IN_APP_NOTIFICATION_MAX_BULK_IDS } from '../constants/in-app-notification.constants';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Valid, distinct notification ids (capped). */
export function normalizeIds(ids: readonly unknown[] | undefined): string[] {
  return [...new Set((ids ?? []).filter((id): id is string => typeof id === 'string' && UUID_PATTERN.test(id)))].slice(
    0,
    IN_APP_NOTIFICATION_MAX_BULK_IDS,
  );
}

/** Ids of an `UPDATE ... RETURNING id` (TypeORM's postgres driver returns `[rows, count]`, others the rows). */
export function returnedIds(result: unknown): string[] {
  const rows = Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result;

  return Array.isArray(rows)
    ? rows.map((row) => (row as { id?: unknown })?.id).filter((id): id is string => typeof id === 'string')
    : [];
}
