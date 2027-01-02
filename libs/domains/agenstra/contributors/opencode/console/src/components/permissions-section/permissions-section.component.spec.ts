import { createEditor, showSection } from '../../testing/editor.testing';

import { PermissionsSectionComponent } from './permissions-section.component';

describe('PermissionsSectionComponent', () => {
  it('adds permissions and policies with careful defaults', async () => {
    const { config } = createEditor();
    const page = await showSection(PermissionsSectionComponent);

    await page.press('Add permission');
    await page.press('Add policy');

    expect(config()).toEqual({
      permissions: [{ action: 'bash', resource: '*', effect: 'ask' }],
      experimental: { policies: [{ effect: 'deny', action: 'provider.use', resource: '*' }] },
    });
  });

  it('limits the output of tools', async () => {
    const { config } = createEditor();
    const page = await showSection(PermissionsSectionComponent);

    await page.enter('#agentConfigToolOutputLines', '10');
    await page.enter('#agentConfigToolOutputBytes', '20');

    expect(config()).toEqual({ tool_output: { max_lines: 10, max_bytes: 20 } });
  });
});
