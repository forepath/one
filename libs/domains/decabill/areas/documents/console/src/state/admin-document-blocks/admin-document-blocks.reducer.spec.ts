import {
  archiveAdminDocumentBlockSuccess,
  createAdminDocumentBlock,
  createAdminDocumentBlockSuccess,
  loadAdminDocumentBlock,
  loadAdminDocumentBlocks,
  loadAdminDocumentBlocksSuccess,
  loadAdminDocumentBlockSuccess,
  loadAdminDocumentBlockVersions,
  loadAdminDocumentBlockVersionsSuccess,
  publishAdminDocumentBlock,
  publishAdminDocumentBlockFailure,
  publishAdminDocumentBlockSuccess,
  updateAdminDocumentBlock,
  updateAdminDocumentBlockFailure,
  updateAdminDocumentBlockSuccess,
} from './admin-document-blocks.actions';
import { adminDocumentBlocksReducer, initialAdminDocumentBlocksState } from './admin-document-blocks.reducer';

describe('adminDocumentBlocksReducer', () => {
  const detail = {
    id: 'x1',
    number: 'BLK-00001',
    name: 'One',
    content: {},
    publishedContent: null,
    validationErrors: [],
  } as never;

  it('stores one loaded page with the total, search and archived filter (replace-page)', () => {
    const loading = adminDocumentBlocksReducer(
      initialAdminDocumentBlocksState,
      loadAdminDocumentBlocks({ search: ' nda ', page: 2, pageSize: 50, includeArchived: true }),
    );

    expect(loading).toEqual(
      expect.objectContaining({ loading: true, page: 2, pageSize: 50, search: 'nda', includeArchived: true }),
    );

    const loaded = adminDocumentBlocksReducer(
      loading,
      loadAdminDocumentBlocksSuccess({ items: [{ id: 'x1' } as never], total: 51 }),
    );

    expect(loaded.items).toHaveLength(1);
    expect(loaded.total).toBe(51);
    expect(loaded.loading).toBe(false);
  });

  it('keeps the archived filter when a load does not pass it', () => {
    const state = adminDocumentBlocksReducer(
      { ...initialAdminDocumentBlocksState, includeArchived: true },
      loadAdminDocumentBlocks({ page: 1 }),
    );

    expect(state.includeArchived).toBe(true);
  });

  it('selects a loaded detail and clears another selection while loading', () => {
    const loaded = adminDocumentBlocksReducer(
      initialAdminDocumentBlocksState,
      loadAdminDocumentBlockSuccess({ block: detail }),
    );

    expect(loaded.selected).toEqual(detail);
    expect(adminDocumentBlocksReducer(loaded, loadAdminDocumentBlock({ id: 'x1' })).selected).toEqual(detail);
    expect(adminDocumentBlocksReducer(loaded, loadAdminDocumentBlock({ id: 'other' })).selected).toBeNull();
  });

  it('remembers the created entry and prepends a light list row', () => {
    const creating = adminDocumentBlocksReducer(
      initialAdminDocumentBlocksState,
      createAdminDocumentBlock({ dto: { name: 'One' } }),
    );

    expect(creating.creating).toBe(true);

    const created = adminDocumentBlocksReducer(creating, createAdminDocumentBlockSuccess({ block: detail }));

    expect(created.lastCreatedId).toBe('x1');
    expect(created.items[0]).toEqual({ id: 'x1', number: 'BLK-00001', name: 'One' });
    expect(created.total).toBe(1);
  });

  it('updates the selected draft and its row', () => {
    const base = { ...initialAdminDocumentBlocksState, items: [{ id: 'x1', name: 'Old' } as never], selected: detail };
    const saving = adminDocumentBlocksReducer(
      base,
      updateAdminDocumentBlock({ id: 'x1', dto: { name: 'New' }, version: 'v1' }),
    );

    expect(saving.saving).toBe(true);

    const saved = adminDocumentBlocksReducer(
      saving,
      updateAdminDocumentBlockSuccess({ block: { ...(detail as object), name: 'New' } as never }),
    );

    expect(saved.saving).toBe(false);
    expect(saved.selected?.name).toBe('New');
    expect(saved.items[0].name).toBe('New');
  });

  it('prepends a published version to the loaded versions of that entry', () => {
    const withVersions = adminDocumentBlocksReducer(
      adminDocumentBlocksReducer(initialAdminDocumentBlocksState, loadAdminDocumentBlockVersions({ id: 'x1' })),
      loadAdminDocumentBlockVersionsSuccess({ id: 'x1', versions: [{ id: 'v1', version: 1 } as never] }),
    );

    expect(withVersions.loadingVersions).toBe(false);

    const publishing = adminDocumentBlocksReducer(
      { ...withVersions, selected: detail },
      publishAdminDocumentBlock({ id: 'x1' }),
    );

    expect(publishing.publishing).toBe(true);

    const published = adminDocumentBlocksReducer(
      publishing,
      publishAdminDocumentBlockSuccess({ version: { id: 'v2', version: 2 } as never, block: detail }),
    );

    expect(published.publishing).toBe(false);
    expect(published.versions.map((version) => version.id)).toEqual(['v2', 'v1']);
    expect(
      adminDocumentBlocksReducer(publishing, publishAdminDocumentBlockFailure({ error: 'Forbidden' })).mutationError,
    ).toBe('Forbidden');
  });

  it('ignores versions of another entry that arrive late', () => {
    const state = adminDocumentBlocksReducer(
      initialAdminDocumentBlocksState,
      loadAdminDocumentBlockVersions({ id: 'x2' }),
    );

    expect(
      adminDocumentBlocksReducer(
        state,
        loadAdminDocumentBlockVersionsSuccess({ id: 'x1', versions: [{ id: 'v1' } as never] }),
      ).versions,
    ).toEqual([]);
  });

  it('replaces an archived row', () => {
    const state = adminDocumentBlocksReducer(
      { ...initialAdminDocumentBlocksState, items: [{ id: 'x1', archivedAt: null } as never], archiving: true },
      archiveAdminDocumentBlockSuccess({ block: { ...(detail as object), archivedAt: '2026-12-19' } as never }),
    );

    expect(state.items[0].archivedAt).toBe('2026-12-19');
    expect(state.archiving).toBe(false);
  });

  it('takes over the version of somebody else who was faster', () => {
    const base = { ...initialAdminDocumentBlocksState, selected: { id: 'x1', name: 'Old' } as never, saving: true };
    const conflict = { id: 'x1', name: 'Other' } as never;
    const refused = adminDocumentBlocksReducer(base, updateAdminDocumentBlockFailure({ error: 'Changed', conflict }));

    expect(refused).toMatchObject({
      selected: { name: 'Other' },
      saving: false,
      mutationError: null,
      isConflict: true,
    });
    expect(
      adminDocumentBlocksReducer(base, updateAdminDocumentBlockFailure({ error: 'Down', conflict: null })),
    ).toMatchObject({ selected: { name: 'Old' }, mutationError: 'Down', isConflict: false });
  });

  it('reloads quietly', () => {
    expect(adminDocumentBlocksReducer(undefined, loadAdminDocumentBlocks({ quiet: true })).loading).toBe(false);
    expect(adminDocumentBlocksReducer(undefined, loadAdminDocumentBlocks({})).loading).toBe(true);
  });
});
