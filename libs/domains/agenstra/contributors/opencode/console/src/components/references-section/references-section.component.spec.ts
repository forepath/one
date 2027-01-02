import { createEditor, showSection } from '../../testing/editor.testing';

import { ReferencesSectionComponent } from './references-section.component';

describe('ReferencesSectionComponent', () => {
  it('adds a reference, changes it and opens what it points to', async () => {
    const { config, host } = createEditor();
    const open = jest.spyOn(window, 'open').mockReturnValue(null);
    const page = await showSection(ReferencesSectionComponent);

    await page.enter('#agentConfigMapListNewKey', 'docs');
    await page.press('Add');
    await page.enter('Local path', './docs/readme.md');
    await page.enter('Git repository', 'https://git.example/docs');
    await page.enter('Branch', 'main');
    await page.enter('Description', 'The docs');
    await page.enter('Hidden', true);

    expect(config()).toEqual({
      references: {
        docs: {
          path: './docs/readme.md',
          repository: 'https://git.example/docs',
          branch: 'main',
          description: 'The docs',
          hidden: true,
        },
      },
    });

    await page.press('Open');
    await page.press('Open URL');
    expect(host.editPathFile).toHaveBeenCalledWith('./docs/readme.md');
    expect(host.openExternalUrl).toHaveBeenCalledWith('https://git.example/docs');
    open.mockRestore();
  });
});
