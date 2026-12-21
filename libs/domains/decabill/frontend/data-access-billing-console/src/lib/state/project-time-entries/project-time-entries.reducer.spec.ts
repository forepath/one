import {
  clearProjectTicketTimeEntries,
  createProjectTimeEntry,
  createProjectTimeEntryFailure,
  createProjectTimeEntrySuccess,
  deleteProjectTimeEntryFailure,
  deleteProjectTimeEntrySuccess,
  loadProjectTicketTimeEntriesFailure,
  loadProjectTicketTimeEntriesPage,
  loadProjectTicketTimeEntriesPageSuccess,
  loadProjectTimeEntries,
  loadProjectTimeEntriesFailure,
  loadProjectTimeEntriesSuccess,
  projectBoardTimeEntryRemoved,
  projectBoardTimeEntryUpsert,
  updateProjectTimeEntryFailure,
  updateProjectTimeEntrySuccess,
} from './project-time-entries.actions';
import { initialProjectTimeEntriesState, projectTimeEntriesReducer } from './project-time-entries.reducer';

describe('projectTimeEntriesReducer', () => {
  const entry = {
    id: 'e-1',
    projectId: 'p-1',
    ticketId: 't-1',
    recordedByUserId: 'u-1',
    durationMinutes: 60,
    startedAt: '2024-01-01T09:00:00.000Z',
    endedAt: '2024-01-01T10:00:00.000Z',
    recordedAt: '2024-01-01T09:00:00.000Z',
    createdAt: '2024-01-01',
  };
  const otherEntry = { ...entry, id: 'e-2', ticketId: 't-2' };
  const scope = { ...initialProjectTimeEntriesState.ticketScope, projectId: 'p-1', ticketId: 't-1' };

  it('loads entries', () => {
    const state = projectTimeEntriesReducer(
      initialProjectTimeEntriesState,
      loadProjectTimeEntries({ projectId: 'p-1' }),
    );

    expect(state.loading).toBe(true);
    expect(state.entries).toEqual([]);
  });

  it('requests a page and stores it with the total (replace-page)', () => {
    const loading = projectTimeEntriesReducer(
      initialProjectTimeEntriesState,
      loadProjectTimeEntries({ projectId: 'p-1', page: 3, pageSize: 50 }),
    );

    expect(loading.page).toBe(3);
    expect(loading.pageSize).toBe(50);

    const done = projectTimeEntriesReducer(loading, loadProjectTimeEntriesSuccess({ entries: [entry], total: 120 }));
    const next = projectTimeEntriesReducer(done, loadProjectTimeEntries({ projectId: 'p-1', page: 4 }));
    const replaced = projectTimeEntriesReducer(
      next,
      loadProjectTimeEntriesSuccess({ entries: [otherEntry], total: 120 }),
    );

    expect(done.entries).toEqual([entry]);
    expect(done.total).toBe(120);
    expect(done.loading).toBe(false);
    // Same project: rows stay until the next page replaces them (no append).
    expect(next.entries).toEqual([entry]);
    expect(next.pageSize).toBe(50);
    expect(replaced.entries).toEqual([otherEntry]);
  });

  it('starts empty on another project', () => {
    const loaded = projectTimeEntriesReducer(
      { ...initialProjectTimeEntriesState, projectId: 'p-1', entries: [entry], total: 1 },
      loadProjectTimeEntries({ projectId: 'p-2' }),
    );

    expect(loaded.entries).toEqual([]);
    expect(loaded.total).toBe(0);
    expect(loaded.page).toBe(1);
  });

  it('stores load failure', () => {
    const state = projectTimeEntriesReducer(
      { ...initialProjectTimeEntriesState, loading: true },
      loadProjectTimeEntriesFailure({ error: 'failed' }),
    );

    expect(state.loading).toBe(false);
    expect(state.error).toBe('failed');
  });

  it('requests a ticket page and stores it with the total (replace-page)', () => {
    const loading = projectTimeEntriesReducer(
      initialProjectTimeEntriesState,
      loadProjectTicketTimeEntriesPage({ projectId: 'p-1', ticketId: 't-1', page: 2, pageSize: 50 }),
    );

    expect(loading.ticketScope).toEqual(
      expect.objectContaining({ ticketId: 't-1', page: 2, pageSize: 50, loading: true, entries: [] }),
    );

    const done = projectTimeEntriesReducer(
      loading,
      loadProjectTicketTimeEntriesPageSuccess({ entries: [entry], total: 51 }),
    );
    const next = projectTimeEntriesReducer(
      done,
      loadProjectTicketTimeEntriesPage({ projectId: 'p-1', ticketId: 't-1', page: 3 }),
    );

    expect(done.ticketScope.entries).toEqual([entry]);
    expect(done.ticketScope.total).toBe(51);
    expect(done.ticketScope.loading).toBe(false);
    // Same ticket: rows stay until the page arrives; the page size carries over.
    expect(next.ticketScope.entries).toEqual([entry]);
    expect(next.ticketScope.pageSize).toBe(50);
    expect(next.ticketScope.page).toBe(3);
  });

  it('starts empty on another ticket and keeps the page size after closing', () => {
    const loaded = {
      ...initialProjectTimeEntriesState,
      ticketScope: { ...scope, entries: [entry], total: 1, pageSize: 50 },
    };
    const other = projectTimeEntriesReducer(
      loaded,
      loadProjectTicketTimeEntriesPage({ projectId: 'p-1', ticketId: 't-2', page: 1, pageSize: 50 }),
    );
    const cleared = projectTimeEntriesReducer(loaded, clearProjectTicketTimeEntries());

    expect(other.ticketScope.entries).toEqual([]);
    expect(other.ticketScope.total).toBe(0);
    expect(cleared.ticketScope.ticketId).toBeNull();
    expect(cleared.ticketScope.pageSize).toBe(50);
  });

  it('counts socket upserts / removals into the ticket total and keeps the page size', () => {
    const full = Array.from({ length: 25 }, (_, i) => ({ ...entry, id: `x-${i}` }));
    const state = { ...initialProjectTimeEntriesState, ticketScope: { ...scope, entries: full, total: 30 } };
    const added = projectTimeEntriesReducer(state, projectBoardTimeEntryUpsert({ entry }));
    const removed = projectTimeEntriesReducer(added, projectBoardTimeEntryRemoved({ id: 'e-1', projectId: 'p-1' }));
    const unknown = projectTimeEntriesReducer(added, projectBoardTimeEntryRemoved({ id: 'nope', projectId: 'p-1' }));

    expect(added.ticketScope.entries).toHaveLength(25);
    expect(added.ticketScope.entries[0]).toEqual(entry);
    expect(added.ticketScope.total).toBe(31);
    expect(removed.ticketScope.total).toBe(30);
    expect(unknown.ticketScope.total).toBe(31);
  });

  it('stores ticket scope failure', () => {
    const state = projectTimeEntriesReducer(
      {
        ...initialProjectTimeEntriesState,
        ticketScope: { ...initialProjectTimeEntriesState.ticketScope, loading: true },
      },
      loadProjectTicketTimeEntriesFailure({ error: 'scope failed' }),
    );

    expect(state.ticketScope.loading).toBe(false);
    expect(state.ticketScope.error).toBe('scope failed');
  });

  it('clears ticket scope', () => {
    const state = projectTimeEntriesReducer(
      {
        ...initialProjectTimeEntriesState,
        ticketScope: { ...scope, entries: [entry], total: 1, error: null },
      },
      clearProjectTicketTimeEntries(),
    );

    expect(state.ticketScope.ticketId).toBeNull();
    expect(state.ticketScope.entries).toEqual([]);
  });

  it('prepends entry on create', () => {
    const state = projectTimeEntriesReducer(initialProjectTimeEntriesState, createProjectTimeEntrySuccess({ entry }));

    expect(state.entries[0]).toEqual(entry);
  });

  it('updates ticket scope on create when matching ticket', () => {
    const state = projectTimeEntriesReducer(
      {
        ...initialProjectTimeEntriesState,
        ticketScope: { ...scope, entries: [], total: 0, error: null },
      },
      createProjectTimeEntrySuccess({ entry }),
    );

    expect(state.ticketScope.entries).toEqual([entry]);
  });

  it('updates entry on success', () => {
    const updated = { ...entry, durationMinutes: 90 };
    const state = projectTimeEntriesReducer(
      {
        ...initialProjectTimeEntriesState,
        entries: [entry],
        ticketScope: { ...scope, entries: [entry], total: 1, error: null },
      },
      updateProjectTimeEntrySuccess({ entry: updated }),
    );

    expect(state.entries[0].durationMinutes).toBe(90);
    expect(state.ticketScope.entries[0].durationMinutes).toBe(90);
  });

  it('deletes entry from project and ticket scope', () => {
    const state = projectTimeEntriesReducer(
      {
        ...initialProjectTimeEntriesState,
        entries: [entry],
        ticketScope: { ...scope, entries: [entry], total: 1, error: null },
      },
      deleteProjectTimeEntrySuccess({ id: 'e-1', projectId: 'p-1' }),
    );

    expect(state.entries).toEqual([]);
    expect(state.ticketScope.entries).toEqual([]);
  });

  it('handles mutation failures', () => {
    expect(
      projectTimeEntriesReducer(
        { ...initialProjectTimeEntriesState, saving: true },
        createProjectTimeEntryFailure({ error: 'create failed' }),
      ).mutationError,
    ).toBe('create failed');
    expect(
      projectTimeEntriesReducer(
        { ...initialProjectTimeEntriesState, saving: true },
        updateProjectTimeEntryFailure({ error: 'update failed' }),
      ).mutationError,
    ).toBe('update failed');
    expect(
      projectTimeEntriesReducer(
        { ...initialProjectTimeEntriesState, saving: true },
        deleteProjectTimeEntryFailure({ error: 'delete failed' }),
      ).mutationError,
    ).toBe('delete failed');
  });

  it('sets saving on mutations and clears ticket scope error', () => {
    const state = projectTimeEntriesReducer(
      {
        ...initialProjectTimeEntriesState,
        ticketScope: { ...scope, entries: [], total: 0, error: 'old' },
      },
      createProjectTimeEntry({ dto: {} as never }),
    );

    expect(state.saving).toBe(true);
    expect(state.ticketScope.error).toBeNull();
  });

  it('does not duplicate entry when socket upsert arrives before create success', () => {
    const afterSocket = projectTimeEntriesReducer(
      initialProjectTimeEntriesState,
      projectBoardTimeEntryUpsert({ entry }),
    );
    const afterCreate = projectTimeEntriesReducer(afterSocket, createProjectTimeEntrySuccess({ entry }));

    expect(afterCreate.entries).toHaveLength(1);
    expect(afterCreate.entries[0]).toEqual(entry);
  });

  it('updates existing entry on socket upsert', () => {
    const updated = { ...entry, durationMinutes: 120 };
    const state = projectTimeEntriesReducer(
      { ...initialProjectTimeEntriesState, entries: [entry] },
      projectBoardTimeEntryUpsert({ entry: updated }),
    );

    expect(state.entries[0].durationMinutes).toBe(120);
  });

  it('removes entry on socket removed', () => {
    const state = projectTimeEntriesReducer(
      {
        ...initialProjectTimeEntriesState,
        entries: [entry],
        ticketScope: { ...scope, entries: [entry], total: 1, error: null },
      },
      projectBoardTimeEntryRemoved({ id: 'e-1', projectId: 'p-1' }),
    );

    expect(state.entries).toEqual([]);
    expect(state.ticketScope.entries).toEqual([]);
  });
});
