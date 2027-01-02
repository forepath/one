import { createEditor, showSection } from '../../testing/editor.testing';

import { ModelsSectionComponent } from './models-section.component';

describe('ModelsSectionComponent', () => {
  it('changes all lists', async () => {
    const { config } = createEditor();
    const page = await showSection(ModelsSectionComponent);

    await page.enter('#agentConfigEnabledProviders', 'openai\nanthropic');
    await page.enter('#agentConfigDisabledProviders', 'plain');
    await page.enter('#agentConfigModelAllow', 'openai/gpt');
    await page.enter('#agentConfigModelDeny', 'anthropic/sonnet');

    expect(config()).toEqual({
      enabled_providers: ['openai', 'anthropic'],
      disabled_providers: ['plain'],
      model_allow: ['openai/gpt'],
      model_deny: ['anthropic/sonnet'],
    });
    expect(page.element.querySelectorAll('opencode-known-model-picker')).toHaveLength(2);
  });

  it('warns about models that are not offered', async () => {
    createEditor({
      layer: 'agent',
      config: { model_allow: ['openai/old'] },
      sync: { syncStatus: 'synced', unavailableModels: ['openai/old'] },
    });
    const page = await showSection(ModelsSectionComponent);
    const warning = page.element.querySelector('[data-testid="agent-config-unavailable-models"]');

    expect(warning?.textContent).toContain('openai/old');
    expect(warning?.textContent).toContain('Not offered');
  });

  it('offers nothing to add to locked lists', async () => {
    createEditor({
      layer: 'agent',
      lockedPaths: ['/enabled_providers', '/disabled_providers', '/model_allow', '/model_deny'],
    });
    const page = await showSection(ModelsSectionComponent);

    expect(page.field('#agentConfigModelAllow').disabled).toBe(true);
    expect(page.element.querySelector('opencode-catalog-typeahead')).toBeNull();
  });
});
