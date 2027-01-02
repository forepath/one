import { event } from '@forepath/shared/backend/util-contributors';

import { FirewallRulePayload, NetworkChangePayload } from '../dto/network-manager-events.dto';

const CHANGE = { payload: NetworkChangePayload, scope: 'network:read', webhook: true } as const;
const RULE = { payload: FirewallRulePayload, scope: 'network:read', webhook: true } as const;
const CHANGE_PARAMS = ['subscriptionId', 'itemId', 'changeId', 'kind'] as const;
const RULE_PARAMS = ['subscriptionId', 'itemId', 'ruleId', 'backend'] as const;

export const NETWORK_MANAGER_EVENTS = [
  event('firewall_rule.created', { ...RULE, notice: { audience: 'customer', severity: 'info', params: RULE_PARAMS } }),
  event('firewall_rule.deleted', { ...RULE, notice: { audience: 'customer', severity: 'info', params: RULE_PARAMS } }),
  event('network_change.applied', {
    ...CHANGE,
    notice: {
      audience: 'customer',
      // IDS / IPS put back by itself, for example after a restart of the server: nobody has changed anything.
      severity: ({ kind }) => (kind === 'ips.repair' ? null : 'success'),
      params: CHANGE_PARAMS,
    },
  }),
  event('network_change.rolled_back', {
    ...CHANGE,
    notice: { audience: 'customer', severity: 'warning', params: CHANGE_PARAMS },
  }),
];
