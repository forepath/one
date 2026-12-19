import type { CustomerDocumentListItem } from '../../types/documents-customer.types';

import {
  clearDocumentDetail,
  loadDocumentDetail,
  loadDocumentDetailSuccess,
  loadDocumentsSuccess,
  loadDocumentsToSignSuccess,
} from './documents.actions';
import { documentsReducer, initialDocumentsState } from './documents.reducer';

function item(id: string, canSign: boolean): CustomerDocumentListItem {
  return {
    id,
    number: `DOC-${id}`,
    title: id,
    language: 'en',
    status: 'in_progress',
    sentAt: null,
    expiresAt: null,
    completedAt: null,
    hasFinal: false,
    myParty: { id: `p-${id}`, roleKey: 'customer', action: 'sign', status: 'invited', canSign },
  };
}

describe('documentsReducer', () => {
  it('keeps only documents the customer can sign in the to-sign list', () => {
    const state = documentsReducer(
      initialDocumentsState,
      loadDocumentsToSignSuccess({
        page: { items: [item('a', true), item('b', false)], total: 2, limit: 100, offset: 0 },
      }),
    );

    expect(state.toSign.map((entry) => entry.id)).toEqual(['a']);
  });

  it('stores pages and the detail (kept while reloading the same document)', () => {
    let state = documentsReducer(
      initialDocumentsState,
      loadDocumentsSuccess({ page: { items: [item('a', false)], total: 7, limit: 1, offset: 0 } }),
    );

    expect(state.total).toBe(7);

    const detail = {
      ...item('a', true),
      message: null,
      allowPaper: false,
      contentPageCount: 1,
      hasContent: true,
      parties: [],
    };

    state = documentsReducer(state, loadDocumentDetailSuccess({ document: detail }));
    state = documentsReducer(state, loadDocumentDetail({ id: 'a' }));
    expect(state.detail).toBe(detail);
    state = documentsReducer(state, loadDocumentDetail({ id: 'b' }));
    expect(state.detail).toBeNull();
    state = documentsReducer({ ...state, detail }, clearDocumentDetail());
    expect(state.detail).toBeNull();
  });
});
