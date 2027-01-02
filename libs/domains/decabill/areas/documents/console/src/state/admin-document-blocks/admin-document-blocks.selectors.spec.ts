import { initialAdminDocumentBlocksState } from './admin-document-blocks.reducer';
import * as selectors from './admin-document-blocks.selectors';

describe('admin-document-blocks selectors', () => {
  it('read the state of the feature', () => {
    const state = { adminDocumentBlocks: { ...initialAdminDocumentBlocksState, page: 2, publishing: true } };

    expect(selectors.selectAdminDocumentBlocksPage(state)).toBe(2);
    expect(selectors.selectAdminDocumentBlocksPublishing(state)).toBe(true);
    expect(selectors.selectSelectedAdminDocumentBlock(state)).toBeNull();
  });
});
