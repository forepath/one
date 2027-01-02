import { createEditor, showSection } from '../../testing/editor.testing';

import { EgressSectionComponent } from './egress-section.component';

describe('EgressSectionComponent', () => {
  it('changes what an environment may reach and tries a destination', async () => {
    const { config } = createEditor();
    const page = await showSection(EgressSectionComponent);

    await page.enter('#agentConfigEgressMode', 'enforce');
    await page.enter('#agentConfigEgress_block_private_networks', 'true');
    await page.enter('#agentConfigEgress_deny_hosts', 'bad.example');

    expect(config()).toEqual({
      egress: { mode: 'enforce', block_private_networks: true, deny_hosts: ['bad.example'] },
    });

    await page.enter('#agentConfigEgressTester', 'https://bad.example');
    expect(page.element.querySelector('[data-testid="agent-config-egress-test-result"]')?.textContent).toContain(
      'blocked',
    );
  });

  it('shows how the guard of an environment is doing and what comes from above', async () => {
    createEditor({
      layer: 'agent',
      egress: { status: 'failed', mode: 'enforce', lastError: 'No rights' } as never,
      inheritedAdditive: [{ path: '/egress/deny_hosts', items: ['bad.example'] }],
    });
    const page = await showSection(EgressSectionComponent);

    expect(page.element.querySelector('[data-testid="agent-config-egress-status"]')?.textContent).toContain('failed');
    expect(page.text).toContain('No rights');
    expect(
      page.element.querySelector('[data-testid="agent-config-egress-inherited-deny_hosts"]')?.textContent,
    ).toContain('bad.example');
  });
});
