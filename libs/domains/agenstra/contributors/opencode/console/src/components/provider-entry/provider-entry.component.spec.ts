import { createEditor, showSection } from '../../testing/editor.testing';

import { ProviderEntryComponent } from './provider-entry.component';

const show = (key: string) =>
  showSection(ProviderEntryComponent, {
    entryKey: key,
    entry: { key, inherited: false, summary: '', dirty: false, deleted: false },
  });

describe('ProviderEntryComponent', () => {
  it('shows the models of the catalog', async () => {
    const { config } = createEditor({ config: { providers: { anthropic: { name: 'A' } } } });
    const page = await show('anthropic');

    expect(page.text).toContain('Models (catalog)');
    expect(page.text).toContain('sonnet');
    await page.enter('Disabled', true);

    expect(config()).toEqual({ providers: { anthropic: { name: 'A', disabled: true } } });
  });

  it('takes the models of an own provider as text', async () => {
    const { config } = createEditor({ config: { providers: { mine: { models: { one: { name: 'One' } } } } } });
    const page = await show('mine');

    await page.enter('Models', 'one\ntwo');

    expect(config()).toMatchObject({ providers: { mine: { models: { one: { name: 'One' } } } } });
    expect(page.isChanged('Models')).toBe(false);
  });

  it('cannot switch on a provider that is not allowed', async () => {
    createEditor({
      layer: 'agent',
      config: { disabled_providers: ['openai'] },
      effective: { providers: { openai: { name: 'O' } } },
      inheritedAdditive: [{ path: '/providers', keys: ['openai'] }],
    });
    const page = await show('openai');

    expect([page.field('Disabled').checked, page.field('Disabled').disabled]).toEqual([true, true]);
  });
});
