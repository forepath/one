import { HttpErrorResponse } from '@angular/common/http';

const ENTRY_CHANGED = 'ENTRY_CHANGED';
const HTTP_CONFLICT = 409;

/** One field in which the entry that was loaded, the input and the saved entry are not all the same. */
export interface EntryDifference<T> {
  field: keyof T & string;
  mine: T[keyof T];
  current: T[keyof T];
  /** Whether the person has changed the field. Otherwise only somebody else has. */
  isMine: boolean;
}

/** The entry as it is saved now, if the server has refused to save because somebody else has changed it. */
export function readEntryConflict<T>(error: unknown): T | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== HTTP_CONFLICT) return null;

  const body = error.error as { code?: string; current?: T } | null;

  return body?.code === ENTRY_CHANGED ? (body.current ?? null) : null;
}

function isSame(left: unknown, right: unknown): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

/** What to show in the conflict dialog. */
export function findDifferences<T extends object>(
  loaded: T,
  mine: Partial<T>,
  current: T,
  fields: readonly (keyof T & string)[],
): EntryDifference<T>[] {
  return fields.flatMap((field) => {
    const value = field in mine ? (mine[field] as T[typeof field]) : loaded[field];

    return isSame(value, current[field])
      ? []
      : [{ field, mine: value, current: current[field], isMine: !isSame(value, loaded[field]) }];
  });
}

/** The saved entry with the changes of the person on top, for the form. Changes of others stay. */
export function applyMyChanges<T extends object>(current: T, differences: readonly EntryDifference<T>[]): T {
  const changes = differences.filter(({ isMine }) => isMine).map(({ field, mine }) => [field, mine]);

  return { ...current, ...(Object.fromEntries(changes) as Partial<T>) };
}
