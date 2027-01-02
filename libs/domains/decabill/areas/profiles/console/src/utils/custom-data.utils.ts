import { concatMap, from, last, type Observable, tap } from 'rxjs';

import type {
  CustomData,
  CustomDataApi,
  CustomDataChange,
  CustomDataRow,
  StoredCustomData,
} from '../types/custom-data.types';

/** Rows without a key are left out. `null` if a key is there twice. */
export function customDataOf(rows: readonly CustomDataRow[]): CustomData | null {
  const entries = rows.map(({ key, value }) => [key.trim(), value] as const).filter(([key]) => key);

  return new Set(entries.map(([key]) => key)).size === entries.length ? Object.fromEntries(entries) : null;
}

/** With every key that exists anywhere, so that a removed entry is a difference too. */
export function withAllKeys(data: CustomData, keys: readonly string[]): Record<string, string | null> {
  return Object.fromEntries(keys.map((key) => [key, data[key] ?? null]));
}

/**
 * Saves only the entries that are different, one request after another. Each one takes the version of the answer before,
 * so that a change of somebody else in between is noticed.
 */
export function saveCustomDataChange<Detail extends StoredCustomData>(
  api: CustomDataApi<Detail>,
  id: string,
  { stored, next }: CustomDataChange,
): Observable<Detail> {
  const before = stored.customData;
  let version = stored.customDataVersion;
  const requests = [
    ...Object.entries(next)
      .filter(([key, value]) => before[key] !== value)
      .map(
        ([key, value]) =>
          () =>
            key in before
              ? api.updateCustomData(id, key, { value }, version)
              : api.addCustomData(id, { key, value }, version),
      ),
    ...Object.keys(before)
      .filter((key) => !(key in next))
      .map((key) => () => api.deleteCustomData(id, key, version)),
  ];

  if (requests.length === 0) return api.getById(id);

  return from(requests).pipe(
    concatMap((send) => send()),
    tap(({ customDataVersion }) => (version = customDataVersion)),
    last(),
  );
}
