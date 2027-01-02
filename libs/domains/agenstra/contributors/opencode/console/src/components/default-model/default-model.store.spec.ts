import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { DefaultModelStore } from './default-model.store';

const open = (options: Parameters<typeof createEditor>[0]) => ({
  ...createEditor(options),
  defaultModel: TestBed.inject(DefaultModelStore),
});

describe('DefaultModelStore', () => {
  it('needs a provider and a model', () => {
    const { defaultModel, config } = open({});

    defaultModel.chooseProvider('openai');
    expect(config()).toEqual({});
    expect(defaultModel.defaultModelOptions()).toEqual([{ id: 'gpt', name: 'GPT' }]);

    defaultModel.chooseModel('gpt');
    expect(config()).toEqual({ model: 'openai/gpt' });

    defaultModel.chooseProvider('anthropic');
    expect(config()).toEqual({});
  });

  it('offers allowed providers and the chosen one', () => {
    const { defaultModel } = open({ config: { disabled_providers: ['openai', 'plain'] } });
    const offered = () => defaultModel.defaultModelProviderOptions().map(({ id }) => id);

    expect(offered()).toEqual(['anthropic']);
    defaultModel.chooseProvider('openai');
    expect(offered()).toEqual(['openai', 'anthropic']);
  });

  it('uses a text field for a provider that the catalog does not know', () => {
    const { defaultModel, config } = open({ config: { model: 'mine/one' } });

    expect(defaultModel.defaultModelUsesPicker()).toBe(false);
    defaultModel.changeText('openai/gpt');
    expect(defaultModel.defaultModelUsesPicker()).toBe(true);
    expect(defaultModel.defaultModelUsesCatalogSelect()).toBe(true);
    expect(config()).toEqual({ model: 'openai/gpt' });
  });

  it('changes nothing that is locked', () => {
    const { defaultModel, config } = open({ lockedPaths: ['/model'] });

    defaultModel.chooseProvider('openai');
    defaultModel.chooseModel('gpt');
    defaultModel.changeText('openai/gpt');

    expect(config()).toEqual({});
  });
});
