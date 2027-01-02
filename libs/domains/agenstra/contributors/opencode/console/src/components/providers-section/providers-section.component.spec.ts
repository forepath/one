import { createEditor, showSection } from '../../testing/editor.testing';

import { ProvidersSectionComponent } from './providers-section.component';

describe('ProvidersSectionComponent', () => {
  it('adds a provider of its own, opens it and removes it', async () => {
    const { config } = createEditor();
    const page = await showSection(ProvidersSectionComponent);

    await page.press('Custom provider');
    await page.enter('#agentConfigCustomProvider', 'mine');
    await page.press('Add');

    expect(page.element.querySelector('#agentConfigCustomProvider')).toBeNull();
    expect(page.element.querySelector('opencode-provider-entry')).not.toBeNull();
    expect(page.text).toContain('mine');

    await page.press('Remove');
    expect(config()).toEqual({});
    expect(page.text).toContain('No provider overrides yet.');
  });

  it('offers nothing to add where the providers are locked', async () => {
    createEditor({ layer: 'agent', lockedPaths: ['/providers'] });
    const page = await showSection(ProvidersSectionComponent);

    expect(page.element.querySelector('#agentConfigBuiltinProvider')).toBeNull();
  });
});
