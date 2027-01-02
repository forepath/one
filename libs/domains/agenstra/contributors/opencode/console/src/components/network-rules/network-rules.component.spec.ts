import { createEditor, showSection } from '../../testing/editor.testing';

import { NetworkRulesComponent } from './network-rules.component';

describe('NetworkRulesComponent', () => {
  it('adds, changes and removes exceptions', async () => {
    const { config } = createEditor();
    const page = await showSection(NetworkRulesComponent);

    expect(page.text).toContain('No network exceptions.');
    await page.press('Add network exception');
    await page.enter('Protocol', 'udp');
    await page.enter('Ports', '53');
    await page.enter('Destinations', '10.0.0.1');
    await page.enter('Description', 'Names');

    expect(config()).toEqual({
      egress: {
        network_allow: [{ protocol: 'udp', ports: '53', destinations: ['10.0.0.1'], description: 'Names' }],
      },
    });

    await page.press('Remove');
    expect(config()).toEqual({});
  });

  it('shows exceptions of the levels above', async () => {
    createEditor({
      layer: 'workspace',
      inheritedAdditive: [
        { path: '/egress/network_allow', items: [{ protocol: 'tcp', ports: '22', destinations: ['git.example'] }] },
      ],
    });
    const page = await showSection(NetworkRulesComponent);

    expect(page.text).toContain('tcp/22');
    expect(page.text).toContain('git.example');
    expect(page.text).toContain('Inherited');
  });
});
