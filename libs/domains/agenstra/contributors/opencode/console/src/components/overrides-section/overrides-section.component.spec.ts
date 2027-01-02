import { createEditor, showSection } from '../../testing/editor.testing';

import { OverridesSectionComponent } from './overrides-section.component';

describe('OverridesSectionComponent', () => {
  it('takes overrides as JSON and shows mistakes', async () => {
    const { draft } = createEditor();
    const page = await showSection(OverridesSectionComponent);

    await page.enter('#agentConfigOverridesJson', '{"shell":"zsh"}');
    expect(draft.overrides()).toEqual({ shell: 'zsh' });
    expect(page.isChanged('Overrides JSON')).toBe(true);

    await page.enter('#agentConfigOverridesJson', '{');
    expect(page.text).toContain('Invalid JSON');
  });
});
