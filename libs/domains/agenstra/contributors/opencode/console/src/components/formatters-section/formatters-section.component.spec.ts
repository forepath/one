import { createEditor, showSection } from '../../testing/editor.testing';

import { FormattersSectionComponent } from './formatters-section.component';

describe('FormattersSectionComponent', () => {
  it('changes a formatter', async () => {
    const { config } = createEditor({ config: { formatter: { prettier: { command: ['x'] } } } });
    const page = await showSection(FormattersSectionComponent);

    await page.press('Edit');
    await page.enter('Command', 'npx\nprettier');
    await page.enter('Extensions', '.ts');
    await page.enter('Environment', 'A=1');
    await page.enter('Disabled', true);

    expect(config()).toEqual({
      formatter: {
        prettier: { command: ['npx', 'prettier'], extensions: ['.ts'], environment: { A: '1' }, disabled: true },
      },
    });
  });

  it('switches all formatters off and on', async () => {
    const { config } = createEditor();
    const page = await showSection(FormattersSectionComponent);

    await page.enter('Enable formatters', false);
    expect(config()).toEqual({ formatter: false });
    expect(page.isChanged('Enable formatters')).toBe(true);
    expect(page.text).not.toContain('No formatter overrides yet.');

    await page.enter('Enable formatters', true);
    expect(config()).toEqual({});
  });

  it('cannot switch off formatters of a level above', async () => {
    createEditor({ layer: 'workspace', inheritedAdditive: [{ path: '/formatter', keys: ['prettier'] }] });

    expect((await showSection(FormattersSectionComponent)).field('Enable formatters').disabled).toBe(true);
  });

  it('changes the limits for images', async () => {
    const { config } = createEditor();
    const page = await showSection(FormattersSectionComponent);

    await page.enter('Auto-resize images', true);
    await page.enter('Max width', '100');
    await page.enter('Max height', '200');
    await page.enter('Max base64 bytes', '300');

    expect(config()).toEqual({
      media: { image: { auto_resize: true, max_width: 100, max_height: 200, max_base64_bytes: 300 } },
    });
  });
});
