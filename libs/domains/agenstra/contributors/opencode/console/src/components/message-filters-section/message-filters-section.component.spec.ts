import { createEditor, showSection } from '../../testing/editor.testing';

import { MessageFiltersSectionComponent } from './message-filters-section.component';

describe('MessageFiltersSectionComponent', () => {
  it('adds a rule, changes it and tries a message', async () => {
    const { config } = createEditor();
    const page = await showSection(MessageFiltersSectionComponent);

    expect(page.text).toContain('No message filter rules yet.');
    await page.press('Add message filter rule');
    await page.enter('Name', 'hide');
    await page.enter('Pattern', 'secret');
    await page.enter('Flags', 'g');
    await page.enter('Direction', 'incoming');
    await page.enter('Action', 'replace');
    await page.enter('Replacement', '***');

    expect(config()).toEqual({
      message_filters: [
        {
          name: 'hide',
          pattern: 'secret',
          flags: 'g',
          direction: 'incoming',
          action: 'replace',
          replacement: '***',
          enabled: true,
        },
      ],
    });

    await page.enter('#agentConfigMessageFilterTester', 'a secret');
    expect(page.element.querySelector('pre')?.textContent).toBe('a ***');
    await page.enter('#agentConfigMessageFilterTesterDirection', 'outgoing');
    expect(page.element.querySelector('pre')).toBeNull();

    await page.enter('Enabled', false);
    await page.press('Remove');
    expect(config()).toEqual({});
  });

  it('moves rules', async () => {
    const rules = ['one', 'two'].map((name) => ({ name, pattern: name, action: 'flag' }));
    const { config } = createEditor({ config: { message_filters: rules } });
    const page = await showSection(MessageFiltersSectionComponent);

    expect([page.buttons('Move up')[0].disabled, page.buttons('Move down')[1].disabled]).toEqual([true, true]);
    await page.press('Move down', 0);

    expect(config()).toEqual({ message_filters: [rules[1], rules[0]] });
  });
});
