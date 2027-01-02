import { TestBed } from '@angular/core/testing';

import { CATALOG_PROVIDERS, createEditor } from '../../testing/editor.testing';
import { SecretsStore } from '../configuration-editor/secrets.store';

import { ProvidersStore } from './providers.store';

const open = (options: Parameters<typeof createEditor>[0] = {}) => ({
  ...createEditor(options),
  providers: TestBed.inject(ProvidersStore),
  secrets: TestBed.inject(SecretsStore),
});

describe('ProvidersStore', () => {
  it('adds a provider of the catalog, whose credentials and models are fixed', () => {
    const { providers, secrets, config } = open();

    providers.addCatalogProvider(CATALOG_PROVIDERS[1]);

    expect(config()).toEqual({ providers: { openai: { env: ['OPENAI_API_KEY'] } } });
    expect(providers.providerMapExpandedKey()).toBe('openai');
    expect(providers.providerEnvKeys('openai')).toEqual(['OPENAI_API_KEY']);
    expect(providers.providerCatalogModels('openai')).toEqual([{ id: 'gpt', name: 'GPT' }]);

    secrets.draftProviderEnvName.set('OTHER');
    providers.addProviderEnvKey('openai');
    providers.setProviderModels('openai', 'other');
    expect(config()).toEqual({ providers: { openai: { env: ['OPENAI_API_KEY'] } } });
  });

  it('adds a provider of its own with credentials and models', () => {
    const { providers, secrets, config } = open({ secretKeys: ['OLD_KEY'] });

    providers.draftCustomProviderId.set('mine');
    providers.addCustomProvider();
    expect(config()).toEqual({});

    providers.toggleCustomProviderMode();
    providers.draftCustomProviderId.set(' mine ');
    providers.addCustomProvider();

    for (const name of ['NEW_KEY', 'NEW_KEY', 'OLD_KEY']) {
      secrets.draftProviderEnvName.set(name);
      providers.addProviderEnvKey('mine');
    }

    providers.setProviderModels('mine', 'one');
    // Models without settings of their own are left out like everything that is empty.
    expect(config()).toEqual({ providers: { mine: { env: ['NEW_KEY', 'OLD_KEY'] } } });
  });

  it('keeps the settings of the models that stay', () => {
    const models = { one: { name: 'One' }, two: { name: 'Two' } };
    const { providers, config } = open({ config: { providers: { mine: { models } } } });

    providers.setProviderModels('mine', ' two ');

    expect(config()).toEqual({ providers: { mine: { models: { two: models.two } } } });
  });

  it('forgets the value of a removed credential', () => {
    const { providers, secrets, config } = open({
      config: { providers: { mine: { env: ['SET', 'NEW'] } } },
      secretKeys: ['SET'],
    });

    secrets.setSecretDraft('NEW', 'value');
    providers.removeProviderEnvKey('mine', 'NEW');
    providers.removeProviderEnvKey('mine', 'SET');

    expect(config()).toEqual({});
    expect(secrets.secretDrafts()).toEqual({ SET: '' });
    expect([...secrets.clearSecretKeys()]).toEqual(['SET']);
  });

  it('reads the credentials of an inherited provider', () => {
    const { providers } = open({
      layer: 'workspace',
      effective: { providers: { up: { env: ['UP_KEY', ' '] }, bare: {} } },
      inheritedAdditive: [{ path: '/providers', keys: ['up', 'bare'] }],
    });

    expect(providers.providerEnvKeys('up')).toEqual(['UP_KEY']);
    expect(providers.providerEnvKeys('bare')).toEqual([]);
    expect(providers.providerEnvKeys('missing')).toEqual([]);
  });

  it('offers models of allowed providers only', () => {
    const { providers } = open({ config: { enabled_providers: ['openai'] } });

    expect(providers.entryModelProviders().map(({ id }) => id)).toEqual(['openai']);
  });
});
