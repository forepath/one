import { initialDocumentSigningState } from './document-signing.reducer';
import * as selectors from './document-signing.selectors';

describe('document-signing selectors', () => {
  it('read the state of the feature', () => {
    const state = {
      documentSigning: {
        ...initialDocumentSigningState,
        session: {
          fields: [
            { key: 'a', own: true },
            { key: 'b', own: false },
          ],
        } as never,
      },
    };

    expect(selectors.selectDocumentSigningOwnFields(state)).toEqual([{ key: 'a', own: true }]);
    expect(selectors.selectDocumentSigningError(state)).toBeNull();
  });
});
