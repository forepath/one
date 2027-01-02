import { initialAdminDocumentsState } from './admin-documents.reducer';
import * as selectors from './admin-documents.selectors';

describe('admin-documents selectors', () => {
  it('read the state of the feature', () => {
    const state = { adminDocuments: { ...initialAdminDocumentsState, total: 4, deletedId: 'd1' } };

    expect(selectors.selectAdminDocumentsTotal(state)).toBe(4);
    expect(selectors.selectAdminDocumentDeletedId(state)).toBe('d1');
    expect(selectors.selectSelectedAdminDocument(state)).toBeNull();
  });
});
