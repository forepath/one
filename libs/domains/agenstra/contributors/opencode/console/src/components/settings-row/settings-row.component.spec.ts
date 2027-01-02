import { createEditor, showSection } from '../../testing/editor.testing';

import { SettingsRowComponent } from './settings-row.component';

describe('SettingsRowComponent', () => {
  it('knows by its path what changed and locks it', async () => {
    const { draft } = createEditor({ config: { mcp: { timeout: { startup: 1 } } } });
    const page = await showSection(SettingsRowComponent, { title: 'Startup', path: 'mcp.timeout.startup', forId: 'x' });

    expect(page.element.querySelector('label')?.getAttribute('for')).toBe('x');
    expect(page.isChanged('Startup')).toBe(false);
    draft.patchPath('mcp.timeout.startup', 2);
    await page.settle();
    expect(page.isChanged('Startup')).toBe(true);

    await page.press('Lock for lower layers');
    expect(draft.locks()).toEqual(['/mcp/timeout/startup']);
    await page.press('Unlock for lower layers');
    expect(draft.locks()).toEqual([]);
  });

  it('only shows the lock of a level above', async () => {
    createEditor({ layer: 'workspace', lockedPaths: ['/shell'] });
    const page = await showSection(SettingsRowComponent, { title: 'Shell', path: 'shell' });

    expect(page.element.querySelector('button')).toBeNull();
    expect(page.element.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Locked by a higher layer');
  });

  it('has no lock without a path', async () => {
    createEditor();
    const page = await showSection(SettingsRowComponent, { title: 'Part', dirty: true, description: 'Help' });

    expect(page.isChanged('Part')).toBe(true);
    expect(page.text).toContain('Help');
    expect(page.element.querySelector('.agent-config-settings-row__lock')).toBeNull();
  });
});
