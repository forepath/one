import {
  archiveAdminDocumentTemplateSuccess,
  createAdminDocumentTemplate,
  createAdminDocumentTemplateSuccess,
  loadAdminDocumentTemplate,
  loadAdminDocumentTemplates,
  loadAdminDocumentTemplatesSuccess,
  loadAdminDocumentTemplateSuccess,
  loadAdminDocumentTemplateVersions,
  loadAdminDocumentTemplateVersionsSuccess,
  publishAdminDocumentTemplate,
  publishAdminDocumentTemplateFailure,
  publishAdminDocumentTemplateSuccess,
  updateAdminDocumentTemplate,
  updateAdminDocumentTemplateFailure,
  updateAdminDocumentTemplateSuccess,
} from './admin-document-templates.actions';
import { adminDocumentTemplatesReducer, initialAdminDocumentTemplatesState } from './admin-document-templates.reducer';

describe('adminDocumentTemplatesReducer', () => {
  const detail = { id: 'x1', number: 'TPL-00001', name: 'One', definition: {}, validationErrors: [] } as never;

  it('stores one loaded page with the total, search and archived filter (replace-page)', () => {
    const loading = adminDocumentTemplatesReducer(
      initialAdminDocumentTemplatesState,
      loadAdminDocumentTemplates({ search: ' nda ', page: 2, pageSize: 50, includeArchived: true }),
    );

    expect(loading).toEqual(
      expect.objectContaining({ loading: true, page: 2, pageSize: 50, search: 'nda', includeArchived: true }),
    );

    const loaded = adminDocumentTemplatesReducer(
      loading,
      loadAdminDocumentTemplatesSuccess({ items: [{ id: 'x1' } as never], total: 51 }),
    );

    expect(loaded.items).toHaveLength(1);
    expect(loaded.total).toBe(51);
    expect(loaded.loading).toBe(false);
  });

  it('keeps the archived filter when a load does not pass it', () => {
    const state = adminDocumentTemplatesReducer(
      { ...initialAdminDocumentTemplatesState, includeArchived: true },
      loadAdminDocumentTemplates({ page: 1 }),
    );

    expect(state.includeArchived).toBe(true);
  });

  it('selects a loaded detail and clears another selection while loading', () => {
    const loaded = adminDocumentTemplatesReducer(
      initialAdminDocumentTemplatesState,
      loadAdminDocumentTemplateSuccess({ template: detail }),
    );

    expect(loaded.selected).toEqual(detail);
    expect(adminDocumentTemplatesReducer(loaded, loadAdminDocumentTemplate({ id: 'x1' })).selected).toEqual(detail);
    expect(adminDocumentTemplatesReducer(loaded, loadAdminDocumentTemplate({ id: 'other' })).selected).toBeNull();
  });

  it('remembers the created entry and prepends a light list row', () => {
    const creating = adminDocumentTemplatesReducer(
      initialAdminDocumentTemplatesState,
      createAdminDocumentTemplate({ dto: { name: 'One' } }),
    );

    expect(creating.creating).toBe(true);

    const created = adminDocumentTemplatesReducer(creating, createAdminDocumentTemplateSuccess({ template: detail }));

    expect(created.lastCreatedId).toBe('x1');
    expect(created.items[0]).toEqual({ id: 'x1', number: 'TPL-00001', name: 'One' });
    expect(created.total).toBe(1);
  });

  it('updates the selected draft and its row', () => {
    const base = {
      ...initialAdminDocumentTemplatesState,
      items: [{ id: 'x1', name: 'Old' } as never],
      selected: detail,
    };
    const saving = adminDocumentTemplatesReducer(
      base,
      updateAdminDocumentTemplate({ id: 'x1', dto: { name: 'New' }, version: 'v1' }),
    );

    expect(saving.saving).toBe(true);

    const saved = adminDocumentTemplatesReducer(
      saving,
      updateAdminDocumentTemplateSuccess({ template: { ...(detail as object), name: 'New' } as never }),
    );

    expect(saved.saving).toBe(false);
    expect(saved.selected?.name).toBe('New');
    expect(saved.items[0].name).toBe('New');
  });

  it('prepends a published version to the loaded versions of that entry', () => {
    const withVersions = adminDocumentTemplatesReducer(
      adminDocumentTemplatesReducer(
        initialAdminDocumentTemplatesState,
        loadAdminDocumentTemplateVersions({ id: 'x1' }),
      ),
      loadAdminDocumentTemplateVersionsSuccess({ id: 'x1', versions: [{ id: 'v1', version: 1 } as never] }),
    );

    expect(withVersions.loadingVersions).toBe(false);

    const publishing = adminDocumentTemplatesReducer(
      { ...withVersions, selected: detail },
      publishAdminDocumentTemplate({ id: 'x1' }),
    );

    expect(publishing.publishing).toBe(true);

    const published = adminDocumentTemplatesReducer(
      publishing,
      publishAdminDocumentTemplateSuccess({ version: { id: 'v2', version: 2 } as never, template: detail }),
    );

    expect(published.publishing).toBe(false);
    expect(published.versions.map((version) => version.id)).toEqual(['v2', 'v1']);
    expect(
      adminDocumentTemplatesReducer(publishing, publishAdminDocumentTemplateFailure({ error: 'Forbidden' }))
        .mutationError,
    ).toBe('Forbidden');
  });

  it('ignores versions of another entry that arrive late', () => {
    const state = adminDocumentTemplatesReducer(
      initialAdminDocumentTemplatesState,
      loadAdminDocumentTemplateVersions({ id: 'x2' }),
    );

    expect(
      adminDocumentTemplatesReducer(
        state,
        loadAdminDocumentTemplateVersionsSuccess({ id: 'x1', versions: [{ id: 'v1' } as never] }),
      ).versions,
    ).toEqual([]);
  });

  it('replaces an archived row', () => {
    const state = adminDocumentTemplatesReducer(
      { ...initialAdminDocumentTemplatesState, items: [{ id: 'x1', archivedAt: null } as never], archiving: true },
      archiveAdminDocumentTemplateSuccess({ template: { ...(detail as object), archivedAt: '2026-12-19' } as never }),
    );

    expect(state.items[0].archivedAt).toBe('2026-12-19');
    expect(state.archiving).toBe(false);
  });

  it('takes over the version of somebody else who was faster', () => {
    const base = { ...initialAdminDocumentTemplatesState, selected: { id: 'x1', name: 'Old' } as never, saving: true };
    const conflict = { id: 'x1', name: 'Other' } as never;
    const refused = adminDocumentTemplatesReducer(
      base,
      updateAdminDocumentTemplateFailure({ error: 'Changed', conflict }),
    );

    expect(refused).toMatchObject({
      selected: { name: 'Other' },
      saving: false,
      mutationError: null,
      isConflict: true,
    });
    expect(
      adminDocumentTemplatesReducer(base, updateAdminDocumentTemplateFailure({ error: 'Down', conflict: null })),
    ).toMatchObject({ selected: { name: 'Old' }, mutationError: 'Down', isConflict: false });
  });

  it('reloads quietly', () => {
    expect(adminDocumentTemplatesReducer(undefined, loadAdminDocumentTemplates({ quiet: true })).loading).toBe(false);
    expect(adminDocumentTemplatesReducer(undefined, loadAdminDocumentTemplates({})).loading).toBe(true);
  });
});
