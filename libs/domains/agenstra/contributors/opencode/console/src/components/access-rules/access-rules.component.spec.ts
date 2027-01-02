import { createEditor, showSection } from '../../testing/editor.testing';

import { AccessRulesComponent } from './access-rules.component';

const INPUTS = {
  path: 'permissions',
  template: { action: 'bash', resource: '*', effect: 'ask' },
  effects: ['ask', 'allow', 'deny'],
  label: 'Permissions',
  addLabel: 'Add permission',
  emptyText: 'No rules',
};

describe('AccessRulesComponent', () => {
  it('adds, changes, moves and removes rules', async () => {
    const { config } = createEditor({ config: { permissions: [{ action: 'read', resource: 'a', effect: 'allow' }] } });
    const page = await showSection(AccessRulesComponent, INPUTS);

    await page.press('Add permission');
    await page.press('Move up', 1);
    await page.enter('Action', 'edit');
    await page.enter('Resource', 'src/**');
    await page.enter('Effect', 'deny');

    expect(config()).toEqual({
      permissions: [
        { action: 'edit', resource: 'src/**', effect: 'deny' },
        { action: 'read', resource: 'a', effect: 'allow' },
      ],
    });
    expect([page.buttons('Move up')[0].disabled, page.buttons('Move down')[1].disabled]).toEqual([true, true]);

    await page.press('Move down', 0);
    await page.press('Remove', 1);
    expect(config()).toEqual({ permissions: [{ action: 'read', resource: 'a', effect: 'allow' }] });
  });

  it('offers only certain actions where there are some', async () => {
    createEditor();
    const page = await showSection(AccessRulesComponent, { ...INPUTS, actions: ['bash', 'other'] });

    expect(page.text).toContain('No rules');
    await page.press('Add permission');

    expect(page.field('Action').tagName).toBe('SELECT');
  });

  it('cannot be changed while it is locked', async () => {
    createEditor({ layer: 'agent', effective: { permissions: [{ action: 'read' }] }, lockedPaths: ['/permissions'] });
    const page = await showSection(AccessRulesComponent, INPUTS);

    expect(page.buttons('Add permission')[0].disabled).toBe(true);
    expect(page.field('Action').disabled).toBe(true);
  });
});
