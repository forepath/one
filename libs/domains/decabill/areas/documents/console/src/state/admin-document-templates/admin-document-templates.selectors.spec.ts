import { initialAdminDocumentTemplatesState } from './admin-document-templates.reducer';
import * as selectors from './admin-document-templates.selectors';

describe('admin-document-templates selectors', () => {
  it('read the state of the feature', () => {
    const state = { adminDocumentTemplates: { ...initialAdminDocumentTemplatesState, page: 2, publishing: true } };

    expect(selectors.selectAdminDocumentTemplatesPage(state)).toBe(2);
    expect(selectors.selectAdminDocumentTemplatesPublishing(state)).toBe(true);
    expect(selectors.selectSelectedAdminDocumentTemplate(state)).toBeNull();
  });
});
