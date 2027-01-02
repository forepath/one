import { createEditor, showSection } from '../../testing/editor.testing';

import { DefaultModelComponent } from './default-model.component';

describe('DefaultModelComponent', () => {
  it('chooses a provider and then one of its models', async () => {
    const { config } = createEditor();
    const page = await showSection(DefaultModelComponent);

    expect(page.field('#agentConfigModel').disabled).toBe(true);
    await page.enter('#agentConfigModelProvider', 'anthropic');
    expect(page.text).toContain('Sonnet (sonnet)');
    await page.enter('#agentConfigModel', 'haiku');

    expect(config()).toEqual({ model: 'anthropic/haiku' });
  });

  it('takes the model as text where the provider lists none', async () => {
    const { config } = createEditor();
    const page = await showSection(DefaultModelComponent);

    await page.enter('#agentConfigModelProvider', 'plain');
    expect(page.field('#agentConfigModel').tagName).toBe('INPUT');
    await page.enter('#agentConfigModel', 'one');

    expect(config()).toEqual({ model: 'plain/one' });
  });

  it('takes both as text for a provider of its own', async () => {
    const { config } = createEditor({ config: { model: 'mine/one' } });
    const page = await showSection(DefaultModelComponent);

    await page.enter('#agentConfigModel', 'mine/two');

    expect(config()).toEqual({ model: 'mine/two' });
  });
});
