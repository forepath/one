import { createEditor, showSection } from '../../testing/editor.testing';

import { PluginsSectionComponent } from './plugins-section.component';

describe('PluginsSectionComponent', () => {
  it('adds, changes and removes plugins', async () => {
    const { config, host } = createEditor();
    const page = await showSection(PluginsSectionComponent);

    expect(page.text).toContain('No plugins yet.');
    await page.press('Add plugin');
    await page.enter('Package', './plugins/mine.ts');
    await page.enter('Options', '{"a":1}');
    expect(config()).toEqual({ plugins: [{ package: './plugins/mine.ts', options: { a: 1 } }] });

    await page.press('Open');
    expect(host.editPathFile).toHaveBeenCalledWith('./plugins/mine.ts');

    await page.press('Remove');
    expect(config()).toEqual({});
  });

  it('shows what comes from above without a way to change it', async () => {
    createEditor({ layer: 'workspace', inheritedAdditive: [{ path: '/plugins', items: ['above'] }] });
    const page = await showSection(PluginsSectionComponent);

    expect(page.text).toContain('Inherited');
    expect(page.field('Package').disabled).toBe(true);
    expect(page.buttons('Remove')[0].disabled).toBe(true);
  });
});
