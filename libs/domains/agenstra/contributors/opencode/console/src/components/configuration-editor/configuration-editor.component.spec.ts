import { createEditor, showSection } from '../../testing/editor.testing';
import type { OpencodeConfigDto } from '../../types/configuration.types';

import { ConfigurationEditorComponent } from './configuration-editor.component';

describe('ConfigurationEditorComponent', () => {
  const tabs = (element: HTMLElement): HTMLElement[] => Array.from(element.querySelectorAll('[role="tab"]'));

  it('loads the configuration and shows a section for each tab', async () => {
    createEditor({ unloaded: true, config: { shell: 'bash' } });
    const page = await showSection(ConfigurationEditorComponent, { layer: 'global' });

    expect(page.field('#agentConfigShell').value).toBe('bash');

    for (const tab of tabs(page.element)) {
      tab.click();
      await page.settle();
      expect(page.element.querySelector('.agent-config-editor__section')?.textContent?.trim()).toBeTruthy();
    }

    expect(tabs(page.element).length).toBeGreaterThan(10);
  });

  it('reports the saved configuration and warns in a dialog about changes', async () => {
    createEditor({ unloaded: true });
    const page = await showSection(ConfigurationEditorComponent, {
      layer: 'workspace',
      clientId: 'client-1',
      presentation: 'modal',
    });
    const saved: OpencodeConfigDto[] = [];

    page.fixture.componentInstance.saved.subscribe((configuration) => saved.push(configuration));
    await page.enter('#agentConfigShell', 'zsh');
    expect(page.text).toContain('Unsaved changes');

    page.fixture.componentInstance.session.save();
    await page.settle();
    expect(saved).toEqual([{ config: { shell: 'zsh' }, overrides: {}, secretKeys: [] }]);
    expect(page.text).not.toContain('Unsaved changes');
  });

  it('shows the JSON instead of the tabs', async () => {
    createEditor({ unloaded: true });
    const page = await showSection(ConfigurationEditorComponent, { layer: 'global' });

    page.fixture.componentInstance.session.toggleMode();
    await page.settle();

    expect(tabs(page.element)).toHaveLength(0);
    expect(page.field('#agentConfigRawJson').value).toBe('{}');
    expect(page.element.classList).toContain('agent-config-editor--page');
  });
});
