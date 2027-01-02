import { createEditor, showSection } from '../../testing/editor.testing';

import { SkillsSectionComponent } from './skills-section.component';

describe('SkillsSectionComponent', () => {
  it('adds and removes skills and instructions', async () => {
    const { config, host } = createEditor({ config: { skills: ['./a.md'], instructions: ['AGENTS.md'] } });
    const page = await showSection(SkillsSectionComponent);
    const [skills, instructions] = Array.from(page.element.querySelectorAll('input'));

    for (const [field, value] of [
      [skills, './b'],
      [instructions, './c'],
    ] as const) {
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }

    await page.settle();
    await page.press('Add', 0);
    await page.press('Add', 1);
    expect(config()).toEqual({ skills: ['./a.md', './b'], instructions: ['AGENTS.md', './c'] });

    await page.press('Open', 0);
    expect(host.editPathFile).toHaveBeenCalledWith('./a.md');
    await page.press('Remove', 0);
    expect(config()).toEqual({ skills: ['./b'], instructions: ['AGENTS.md', './c'] });
  });
});
