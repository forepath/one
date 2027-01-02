import { saveFile } from '@forepath/shared/frontend/util-download';
import type { Store } from '@ngrx/store';
import { firstValueFrom, of, throwError } from 'rxjs';

import type { SigningKeysService } from '../../services/signing-keys.service';
import { createTestKey } from '../../testing/signing-keys.testing';

import { SigningKeysActions } from './signing-keys.actions';
import { signingKeysEffects } from './signing-keys.effects';

jest.mock('@forepath/shared/frontend/util-download', () => ({ saveFile: jest.fn() }));

describe('effects of the signing keys', () => {
  const query = { kind: 'signer' as const, limit: 25, offset: 25 };
  const store = { select: () => of(query) } as unknown as Store;
  const refused = () => throwError(() => ({ error: { message: 'Forbidden resource' } }));
  const offline = () => throwError(() => new Error('offline'));
  const service = (answers: Partial<SigningKeysService>) => answers as SigningKeysService;

  it('loads the page that is shown, also in the background and after a new key', async () => {
    const page = { items: [createTestKey()], total: 1, limit: 25, offset: 25 };
    const list = jest.fn(() => of(page));

    for (const action of [
      SigningKeysActions.loadKeys({ query }),
      SigningKeysActions.reloadKeys(),
      SigningKeysActions.rotatePlatformKeySuccess(),
    ]) {
      await expect(firstValueFrom(signingKeysEffects.loadKeys(of(action), store, service({ list })))).resolves.toEqual(
        SigningKeysActions.loadKeysSuccess({ page }),
      );
      expect(list).toHaveBeenLastCalledWith(query);
    }
  });

  it('says why the keys could not be loaded', async () => {
    const action = of(SigningKeysActions.loadKeys({ query }));

    await expect(
      firstValueFrom(signingKeysEffects.loadKeys(action, store, service({ list: offline }))),
    ).resolves.toEqual(SigningKeysActions.loadKeysFailure({ error: 'The signing keys could not be loaded.' }));
  });

  it('replaces the key of the platform', async () => {
    const action = of(SigningKeysActions.rotatePlatformKey());

    await expect(
      firstValueFrom(
        signingKeysEffects.rotatePlatformKey(action, service({ rotatePlatformKey: () => of(createTestKey()) })),
      ),
    ).resolves.toEqual(SigningKeysActions.rotatePlatformKeySuccess());
    await expect(
      firstValueFrom(signingKeysEffects.rotatePlatformKey(action, service({ rotatePlatformKey: refused }))),
    ).resolves.toEqual(SigningKeysActions.rotatePlatformKeyFailure({ error: 'Forbidden resource' }));
  });

  it('downloads the root certificates', async () => {
    const certificates = new Blob(['pem']);
    const action = of(SigningKeysActions.downloadRootCertificates());
    const success = SigningKeysActions.downloadRootCertificatesSuccess({ certificates });

    await expect(
      firstValueFrom(
        signingKeysEffects.downloadRootCertificates(
          action,
          service({ downloadRootCertificates: () => of(certificates) }),
        ),
      ),
    ).resolves.toEqual(success);
    await expect(
      firstValueFrom(
        signingKeysEffects.downloadRootCertificates(action, service({ downloadRootCertificates: offline })),
      ),
    ).resolves.toEqual(
      SigningKeysActions.downloadRootCertificatesFailure({
        error: 'The root certificates could not be downloaded.',
      }),
    );
    signingKeysEffects.saveRootCertificates(of(success)).subscribe();
    expect(saveFile).toHaveBeenCalledWith(certificates, 'document-signing-root-certificates.pem');
  });

  it('tells what happened', () => {
    const notify = { success: jest.fn(), error: jest.fn() };
    const actions = of(
      SigningKeysActions.rotatePlatformKeySuccess(),
      SigningKeysActions.rotatePlatformKeyFailure({ error: 'one' }),
      SigningKeysActions.downloadRootCertificatesFailure({ error: 'two' }),
    );

    signingKeysEffects.reportResults(actions as never, notify as never).subscribe();
    expect(notify.success.mock.calls).toEqual([['The platform key was rotated.']]);
    expect(notify.error.mock.calls).toEqual([['one'], ['two']]);
  });
});
