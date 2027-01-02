import { initialDocumentsState } from './documents.reducer';
import * as selectors from './documents.selectors';

describe('documents selectors', () => {
  it('read the state of the feature', () => {
    const state = { documents: { ...initialDocumentsState, total: 4, detailError: 'Gone' } };

    expect(selectors.selectDocumentsTotal(state)).toBe(4);
    expect(selectors.selectDocumentDetailError(state)).toBe('Gone');
    expect(selectors.selectDocumentsToSign(state)).toEqual([]);
  });
});
