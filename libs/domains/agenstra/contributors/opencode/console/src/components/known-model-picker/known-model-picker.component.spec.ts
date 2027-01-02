import { TestBed } from '@angular/core/testing';

import { createEditor, showSection } from '../../testing/editor.testing';
import { ModelListsStore } from '../models-section/model-lists.store';

import { KnownModelPickerComponent } from './known-model-picker.component';

describe('KnownModelPickerComponent', () => {
  it('adds a model of the chosen provider', async () => {
    const { config } = createEditor();
    const page = await showSection(KnownModelPickerComponent, { list: 'model_deny' });

    expect(page.element.querySelector('#agentConfigDenyKnownModelProvider')).not.toBeNull();
    expect(page.field('#agentConfigDenyKnownModel').disabled).toBe(true);

    TestBed.inject(ModelListsStore).chooseProvider('model_deny', 'anthropic');
    await page.settle();
    expect(page.text).toContain('Anthropic (anthropic)');
    await page.enter('#agentConfigDenyKnownModel', 'sonnet');
    await page.press('Add');

    expect(config()).toEqual({ model_deny: ['anthropic/sonnet'] });
  });

  it('takes the model as text and can forget the provider', async () => {
    createEditor();
    const page = await showSection(KnownModelPickerComponent, { list: 'model_allow' });

    TestBed.inject(ModelListsStore).chooseProvider('model_allow', 'plain');
    await page.settle();
    expect(page.field('#agentConfigAllowKnownModel').tagName).toBe('INPUT');

    await page.press('Clear provider');
    expect(page.element.querySelector('#agentConfigAllowKnownModelProvider')).not.toBeNull();
  });
});
