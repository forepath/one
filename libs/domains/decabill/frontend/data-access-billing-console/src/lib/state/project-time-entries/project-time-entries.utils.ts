import type { ProjectTimeEntryResponse } from '../../types/projects.types';

import type { ProjectTicketTimeEntriesScope } from './project-time-entries.reducer';

export function upsertProjectTimeEntry(
  entries: ProjectTimeEntryResponse[],
  entry: ProjectTimeEntryResponse,
): ProjectTimeEntryResponse[] {
  const idx = entries.findIndex((e) => e.id === entry.id);

  if (idx < 0) {
    return [entry, ...entries];
  }

  return entries.map((e) => (e.id === entry.id ? entry : e));
}

export function removeProjectTimeEntry(entries: ProjectTimeEntryResponse[], id: string): ProjectTimeEntryResponse[] {
  return entries.filter((e) => e.id !== id);
}

/**
 * Applies a created / updated entry to the open ticket's scope: added (total + 1, the page keeps its size) when it
 * belongs to the ticket, dropped (total - 1) when it moved to another ticket.
 */
export function syncTicketScopeOnUpsert(
  scope: ProjectTicketTimeEntriesScope,
  entry: ProjectTimeEntryResponse,
): ProjectTicketTimeEntriesScope {
  if (!scope.ticketId || scope.projectId !== entry.projectId) {
    return scope;
  }

  const hadEntry = scope.entries.some((e) => e.id === entry.id);
  const matches = entry.ticketId === scope.ticketId;

  if (matches) {
    const entries = upsertProjectTimeEntry(scope.entries, entry);

    return hadEntry
      ? { ...scope, entries }
      : { ...scope, entries: entries.slice(0, Math.max(scope.pageSize, scope.entries.length)), total: scope.total + 1 };
  }

  if (hadEntry) {
    return { ...scope, entries: removeProjectTimeEntry(scope.entries, entry.id), total: Math.max(0, scope.total - 1) };
  }

  return scope;
}

/** Drops a deleted entry from the open ticket's scope (total - 1 when it was on the page). */
export function removeFromTicketScope(
  scope: ProjectTicketTimeEntriesScope,
  projectId: string,
  id: string,
): ProjectTicketTimeEntriesScope {
  if (scope.projectId !== projectId || !scope.entries.some((e) => e.id === id)) {
    return scope;
  }

  return { ...scope, entries: removeProjectTimeEntry(scope.entries, id), total: Math.max(0, scope.total - 1) };
}
