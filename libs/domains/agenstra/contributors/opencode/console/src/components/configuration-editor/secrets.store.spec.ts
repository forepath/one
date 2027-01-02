import { TestBed } from '@angular/core/testing';

import { SecretsStore } from './secrets.store';

describe('SecretsStore', () => {
  let secrets: SecretsStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [SecretsStore] });
    secrets = TestBed.inject(SecretsStore);
    secrets.secretKeys.set(['SET']);
  });

  it('removes a secret that is set when its field is emptied', () => {
    secrets.setSecretDraft('SET', ' ');
    secrets.setSecretDraft('OTHER', ' ');

    expect([...secrets.clearSecretKeys()]).toEqual(['SET']);
    expect([secrets.isSecretDirty('SET'), secrets.isSecretDirty('OTHER')]).toEqual([true, false]);

    secrets.setSecretDraft('SET', 'value');
    expect(secrets.clearSecretKeys().size).toBe(0);
    expect(secrets.isSecretDirty('SET')).toBe(true);
  });

  it('knows which secrets are set and forgets what was typed', () => {
    secrets.setSecretDraft('SET', '');
    secrets.draftProviderEnvName.set('NAME');
    secrets.forgetDrafts();

    expect([secrets.secretSet('SET'), secrets.secretSet('OTHER')]).toEqual([true, false]);
    expect([secrets.secretDrafts(), secrets.clearSecretKeys().size, secrets.draftProviderEnvName()]).toEqual([
      {},
      0,
      '',
    ]);
  });
});
