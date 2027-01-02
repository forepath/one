import { createTestKey } from '../../testing/signing-keys.testing';

import { SigningKeysActions } from './signing-keys.actions';
import { INITIAL_SIGNING_KEYS_STATE, signingKeysReducer } from './signing-keys.reducer';

describe('signingKeysReducer', () => {
  const page = { items: [createTestKey()], total: 1, limit: 25, offset: 0 };
  const loaded = signingKeysReducer(INITIAL_SIGNING_KEYS_STATE, SigningKeysActions.loadKeysSuccess({ page }));

  it('keeps the rows while others load, and when that fails', () => {
    const query = { kind: 'signer' as const };
    const loading = signingKeysReducer(loaded, SigningKeysActions.loadKeys({ query }));

    expect(loading).toMatchObject({ keys: page.items, total: 1, query, isLoading: true });
    expect(signingKeysReducer(loading, SigningKeysActions.loadKeysFailure({ error: 'offline' }))).toMatchObject({
      keys: page.items,
      isLoading: false,
      error: 'offline',
    });
  });

  it('does not show that it loads in the background', () => {
    expect(signingKeysReducer(loaded, SigningKeysActions.reloadKeys())).toBe(loaded);
  });

  it('knows what runs', () => {
    const rotating = signingKeysReducer(loaded, SigningKeysActions.rotatePlatformKey());
    const downloading = signingKeysReducer(loaded, SigningKeysActions.downloadRootCertificates());

    expect(rotating.isRotating).toBe(true);
    expect(signingKeysReducer(rotating, SigningKeysActions.rotatePlatformKeySuccess()).isRotating).toBe(false);
    expect(signingKeysReducer(rotating, SigningKeysActions.rotatePlatformKeyFailure({ error: 'no' })).isRotating).toBe(
      false,
    );
    expect(downloading.isDownloadingRoots).toBe(true);
    expect(
      signingKeysReducer(downloading, SigningKeysActions.downloadRootCertificatesSuccess({ certificates: new Blob() }))
        .isDownloadingRoots,
    ).toBe(false);
  });
});
