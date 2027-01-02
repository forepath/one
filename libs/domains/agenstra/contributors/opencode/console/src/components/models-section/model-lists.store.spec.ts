import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { ModelListsStore } from './model-lists.store';

const open = (options: Parameters<typeof createEditor>[0] = {}) => ({
  ...createEditor(options),
  models: TestBed.inject(ModelListsStore),
});

describe('ModelListsStore', () => {
  it('adds a model that the list does not have yet', () => {
    const { models, config } = open({ config: { model_allow: ['anthropic/sonnet'] } });
    const choice = models.choiceFor('model_allow');

    models.chooseProvider('model_allow', 'anthropic');
    expect(choice.provider()?.name).toBe('Anthropic');
    expect(choice.options().map(({ id }) => id)).toEqual(['haiku']);

    choice.modelId.set('haiku');
    models.addModel('model_allow');
    expect(config()).toEqual({ model_allow: ['anthropic/sonnet', 'anthropic/haiku'] });
    expect([choice.providerId(), choice.modelId()]).toEqual(['', '']);
  });

  it('keeps the provider as long as it has more models', () => {
    const { models } = open();

    models.chooseProvider('model_deny', 'anthropic');
    models.choiceFor('model_deny').modelId.set('haiku');
    models.addModel('model_deny');

    expect(models.choiceFor('model_deny').providerId()).toBe('anthropic');
    expect(models.choiceFor('model_allow').providerId()).toBe('');
  });

  it('lists allowed models that the environment does not offer', () => {
    const { models } = open({
      layer: 'agent',
      config: { model_allow: ['anthropic/sonnet'] },
      sync: { syncStatus: 'synced', unavailableModels: ['anthropic/old', 'anthropic/old'] },
    });

    expect(models.unavailableAllowModels()).toEqual([{ ref: 'anthropic/old', reason: 'notOffered' }]);
  });
});
