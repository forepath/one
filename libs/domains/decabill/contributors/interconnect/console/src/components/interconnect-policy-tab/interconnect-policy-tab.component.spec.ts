import { byTestId, renderInterconnect } from '../../testing/interconnect-tabs.testing';
import { DETAIL, HUB_ID, NETWORK_ID, SECTIONS, SUBNET_ID } from '../../testing/interconnect.testing';

import { InterconnectPolicyTabComponent } from './interconnect-policy-tab.component';

describe('InterconnectPolicyTabComponent', () => {
  const setup = () => renderInterconnect(InterconnectPolicyTabComponent, { detail: DETAIL, writable: true });

  it('shows what add-ons opened, read-only', () => {
    const { fixture, facade } = setup();

    facade.sections$.next({
      policy: {
        defaultPolicy: 'deny',
        rules: [],
        uses: [
          {
            module: 'container-manager',
            label: 'Swarm production',
            memberIds: [HUB_ID],
            ports: ['2377/tcp', '4789/udp'],
          },
        ],
      },
    } as never);
    fixture.detectChanges();

    const text = byTestId('interconnect-policy-uses')?.textContent;

    expect(text).toContain('Swarm production');
    expect(text).toContain('2377/tcp, 4789/udp');
  });

  it('edits and saves the ordered rules', () => {
    const { component: policy, facade } = setup();

    expect(policy.rows).toHaveLength(1);
    expect(policy.valid()).toBe(true);

    policy.rowsChange([...policy.rows, { ...policy.rows[0], protocol: 'icmp', port: '22' }]);

    expect(policy.valid()).toBe(false);

    policy.rows[1].port = '';
    policy.save();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'replacePolicy',
      networkId: NETWORK_ID,
      defaultPolicy: 'deny',
      rules: [
        {
          action: 'allow',
          protocol: 'tcp',
          port: '22',
          sourceKind: 'member',
          sourceRef: HUB_ID,
          destinationKind: 'subnet',
          destinationRef: SUBNET_ID,
          comment: 'ssh',
        },
        {
          action: 'allow',
          protocol: 'icmp',
          sourceKind: 'member',
          sourceRef: HUB_ID,
          destinationKind: 'subnet',
          destinationRef: SUBNET_ID,
          comment: 'ssh',
        },
      ],
    });
  });

  it('keeps unsaved rules when the policy is loaded again, and drops them on request', () => {
    const { component, facade } = setup();

    component.rowsChange([]);
    facade.sections$.next({ ...SECTIONS });

    expect(component.rows).toEqual([]);

    component.reset();

    expect(component.rows).toHaveLength(1);
    expect(component.dirty()).toBe(false);
  });
});
