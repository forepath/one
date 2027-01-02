import { createEditor, showSection } from '../../testing/editor.testing';

import { CommandsSectionComponent } from './commands-section.component';

describe('CommandsSectionComponent', () => {
  it('adds a command and changes it', async () => {
    const { config } = createEditor();
    const page = await showSection(CommandsSectionComponent);

    await page.enter('#agentConfigMapListNewKey', 'review');
    await page.press('Add');
    await page.enter('Template', 'Review $ARGUMENTS');
    await page.enter('Description', 'Reviews');
    await page.enter('Run as subagent', true);

    expect(config()).toEqual({
      commands: { review: { template: 'Review $ARGUMENTS', description: 'Reviews', subagent: true } },
    });
  });

  it.each([
    ['agent', 1],
    ['workspace', 0],
  ] as const)('looks up running agents on the level "%s" %i times', async (layer, count) => {
    const { facade } = createEditor({
      layer,
      config: { commands: { review: { template: 'x' } }, agents: { reviewer: {} } },
    });
    const page = await showSection(CommandsSectionComponent);

    await page.press('Edit');
    page.field('Agent').focus();
    page.field('Agent').dispatchEvent(new Event('focus'));
    await page.settle();

    expect(facade.listAgents).toHaveBeenCalledTimes(count);
  });
});
