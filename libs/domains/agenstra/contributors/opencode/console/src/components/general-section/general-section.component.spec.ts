import { createEditor, showSection } from '../../testing/editor.testing';

import { GeneralSectionComponent } from './general-section.component';

describe('GeneralSectionComponent', () => {
  it('changes all settings', async () => {
    const { config } = createEditor();
    const page = await showSection(GeneralSectionComponent);

    await page.enter('#agentConfigShell', 'zsh');
    await page.enter('#agentConfigUsername', 'me');
    await page.enter('#agentConfigShare', 'auto');
    await page.enter('#agentConfigUpdate', 'notify');
    await page.enter('#agentConfigSnapshots', true);
    await page.enter('#agentConfigSubagentDepth', '2');
    await page.enter('#agentConfigWorktree', 'trees');
    await page.enter('#agentConfigWatcherIgnore', 'dist\ntmp');

    expect(config()).toEqual({
      shell: 'zsh',
      username: 'me',
      share: 'auto',
      update: 'notify',
      snapshots: true,
      subagent_depth: 2,
      worktree: { directory: 'trees' },
      watcher: { ignore: ['dist', 'tmp'] },
    });
    expect(page.element.querySelector('opencode-default-model')).not.toBeNull();
  });

  it('locks a setting for the levels below', async () => {
    const { draft } = createEditor({ config: { shell: 'bash' } });
    const page = await showSection(GeneralSectionComponent);

    page.row('Shell').querySelector<HTMLButtonElement>('button[aria-pressed]')?.click();
    await page.settle();

    expect(draft.locks()).toEqual(['/shell']);
    expect(page.field('#agentConfigShell').disabled).toBe(true);
  });
});
