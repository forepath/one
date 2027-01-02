import { createEditor, showSection } from '../../testing/editor.testing';

import { RawConfigurationComponent } from './raw-configuration.component';

describe('RawConfigurationComponent', () => {
  it('shows mistakes while somebody types', async () => {
    createEditor({ config: { shell: 'bash' } });
    const page = await showSection(RawConfigurationComponent);

    expect(JSON.parse(page.field('#agentConfigRawJson').value)).toEqual({ shell: 'bash' });
    await page.enter('#agentConfigRawJson', '{');

    expect(page.text).toContain('Invalid JSON');
    expect(page.text).not.toContain('Accumulated configuration');
  });

  it('shows the result of all levels below the first one', async () => {
    createEditor({ layer: 'workspace', effective: { shell: 'from above' } });
    const page = await showSection(RawConfigurationComponent);

    expect(page.element.querySelector('pre')?.textContent).toContain('from above');
  });
});
