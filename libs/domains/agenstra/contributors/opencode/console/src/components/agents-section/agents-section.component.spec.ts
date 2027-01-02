import { createEditor, showSection } from '../../testing/editor.testing';

import { AgentsSectionComponent } from './agents-section.component';

describe('AgentsSectionComponent', () => {
  it('adds an agent and changes it', async () => {
    const { config } = createEditor();
    const page = await showSection(AgentsSectionComponent);

    await page.enter('#agentConfigMapListNewKey', 'reviewer');
    await page.press('Add');
    await page.enter('Description', 'Reviews');
    await page.enter('Mode', 'subagent');
    await page.enter('System prompt', 'Be kind');
    await page.enter('Color', '#fff');
    await page.enter('Steps', '12');
    await page.enter('Disabled', true);
    await page.enter('Hidden', true);

    expect(config()).toEqual({
      agents: {
        reviewer: {
          mode: 'subagent',
          description: 'Reviews',
          system: 'Be kind',
          color: '#fff',
          steps: 12,
          disabled: true,
          hidden: true,
        },
      },
    });
    expect(page.row('Model').querySelector('opencode-provider-model-select')).not.toBeNull();

    await page.press('Remove');
    expect(page.text).toContain('No agent overrides yet.');
  });
});
