import { checkEventData } from '@forepath/shared/backend/util-contributors';

import { NETWORK_MANAGER_EVENTS } from './network-manager.events';

const ids = {
  subscriptionId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01',
  itemId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a02',
};
const change = { ...ids, changeId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a03', kind: 'rule.create' };
const rule = { ...ids, ruleId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a04', backend: 'ufw' };
const [created, , applied, rolledBack] = NETWORK_MANAGER_EVENTS;

describe('events of Network', () => {
  it('keep the names that webhooks are subscribed to', () => {
    expect(NETWORK_MANAGER_EVENTS.map(({ type, webhook }) => [type, webhook])).toEqual([
      ['firewall_rule.created', true],
      ['firewall_rule.deleted', true],
      ['network_change.applied', true],
      ['network_change.rolled_back', true],
    ]);
  });

  it('send ids and never the content of rules', () => {
    expect(checkEventData(created, { ...rule, ports: '22' })).toEqual({ data: rule, problems: [] });
    expect(checkEventData(rolledBack, change)).toEqual({ data: change, problems: [] });
  });

  it('say nothing when IDS / IPS put itself back', () => {
    const { severity } = applied.notice ?? {};

    expect(typeof severity === 'function' && severity({ ...change, kind: 'ips.repair' } as never)).toBeNull();
    expect(typeof severity === 'function' && severity(change as never)).toBe('success');
  });
});
