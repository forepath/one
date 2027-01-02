import {
  addAdminDocumentLink,
  adminDocumentActionFailure,
  adminDocumentChanged,
  createAdminDocumentSuccess,
  deleteAdminDocumentSuccess,
  deliverAdminDocumentSuccess,
  loadAdminDocument,
  loadAdminDocuments,
  loadAdminDocumentsSuccess,
  loadAdminDocumentSuccess,
  sendAdminDocument,
  updateAdminDocument,
} from './admin-documents.actions';
import { adminDocumentsReducer, initialAdminDocumentsState } from './admin-documents.reducer';

describe('adminDocumentsReducer', () => {
  const detail = {
    id: 'd1',
    number: 'DOC-2026-00001',
    title: 'NDA',
    status: 'draft',
    partyCounts: { signers: 1, signed: 0, cc: 0 },
    parties: [],
    sendProblems: [],
  } as never;

  it('stores a page with search and status filter; omitted status keeps it, null clears it', () => {
    const loading = adminDocumentsReducer(
      initialAdminDocumentsState,
      loadAdminDocuments({ search: ' nda ', page: 2, status: 'completed' }),
    );

    expect(loading).toEqual(expect.objectContaining({ loading: true, page: 2, search: 'nda', status: 'completed' }));
    expect(adminDocumentsReducer(loading, loadAdminDocuments({})).status).toBe('completed');
    expect(adminDocumentsReducer(loading, loadAdminDocuments({ status: null })).status).toBeNull();

    const loaded = adminDocumentsReducer(
      loading,
      loadAdminDocumentsSuccess({ items: [{ id: 'd1' } as never], total: 3 }),
    );

    expect(loaded.items).toHaveLength(1);
    expect(loaded.total).toBe(3);
  });

  it('selects the loaded document and remembers created ones', () => {
    const loaded = adminDocumentsReducer(initialAdminDocumentsState, loadAdminDocumentSuccess({ document: detail }));

    expect(loaded.selected).toEqual(detail);
    expect(adminDocumentsReducer(loaded, loadAdminDocument({ id: 'x' })).selected).toBeNull();

    const created = adminDocumentsReducer(initialAdminDocumentsState, createAdminDocumentSuccess({ document: detail }));

    expect(created.lastCreatedId).toBe('d1');
    expect(created.items[0]).toEqual(expect.objectContaining({ id: 'd1', number: 'DOC-2026-00001' }));
    expect((created.items[0] as unknown as Record<string, unknown>)['parties']).toBeUndefined();
  });

  it('applies changes of the open document and records the action', () => {
    const base = { ...initialAdminDocumentsState, selected: detail, items: [{ id: 'd1', status: 'draft' } as never] };
    const saving = adminDocumentsReducer(base, updateAdminDocument({ id: 'd1', dto: {}, version: 'v1' }));

    expect(saving.saving).toBe(true);

    const acting = adminDocumentsReducer(saving, sendAdminDocument({ id: 'd1' }));

    expect(acting.acting).toBe(true);

    const sent = adminDocumentsReducer(
      acting,
      adminDocumentChanged({ document: { ...(detail as object), status: 'in_progress' } as never, action: 'send' }),
    );

    expect(sent).toEqual(expect.objectContaining({ saving: false, acting: false, lastAction: 'send' }));
    expect(sent.selected?.status).toBe('in_progress');
    expect(sent.items[0].status).toBe('in_progress');
  });

  it('keeps the error of a failed action', () => {
    const state = adminDocumentsReducer(
      adminDocumentsReducer(initialAdminDocumentsState, addAdminDocumentLink({ id: 'd1', link: {} as never })),
      adminDocumentActionFailure({ error: 'Not found', action: 'addLink' }),
    );

    expect(state).toEqual(expect.objectContaining({ acting: false, mutationError: 'Not found', error: null }));
  });

  it('records deliveries and deletions', () => {
    const delivered = adminDocumentsReducer(
      { ...initialAdminDocumentsState, selected: detail },
      deliverAdminDocumentSuccess({ job: { id: 'j1' } as never, document: detail }),
    );

    expect(delivered.lastDelivery).toEqual({ id: 'j1' });
    expect(delivered.lastAction).toBe('deliver');

    const deleted = adminDocumentsReducer(
      { ...initialAdminDocumentsState, selected: detail, items: [{ id: 'd1' } as never], total: 1 },
      deleteAdminDocumentSuccess({ id: 'd1' }),
    );

    expect(deleted).toEqual(expect.objectContaining({ deletedId: 'd1', selected: null, items: [], total: 0 }));
  });

  it('takes over the version of somebody else who was faster', () => {
    const base = adminDocumentsReducer(
      undefined,
      loadAdminDocumentSuccess({ document: { id: 'd1', title: 'Old' } as never }),
    );
    const conflict = { id: 'd1', title: 'Other' } as never;

    expect(
      adminDocumentsReducer(base, adminDocumentActionFailure({ error: 'Changed', action: 'update', conflict })),
    ).toMatchObject({ selected: { title: 'Other' }, mutationError: null, isConflict: true });
  });

  it('reloads quietly', () => {
    expect(adminDocumentsReducer(undefined, loadAdminDocuments({ quiet: true })).loading).toBe(false);
    expect(adminDocumentsReducer(undefined, loadAdminDocument({ id: 'd1', quiet: true })).loadingDetail).toBe(false);
  });
});
