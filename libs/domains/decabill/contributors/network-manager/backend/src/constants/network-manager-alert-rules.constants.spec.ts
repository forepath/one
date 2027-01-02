import { ALERT_RULE_KEY_PATTERN } from '@forepath/decabill/backend/util-contributor-host';

import { NETWORK_MANAGER_ALERT_RULES } from './network-manager-alert-rules.constants';

it('the alert rules compare own charts and notices', () => {
  expect(new Set(NETWORK_MANAGER_ALERT_RULES.map((rule) => rule.key)).size).toBe(NETWORK_MANAGER_ALERT_RULES.length);

  for (const rule of NETWORK_MANAGER_ALERT_RULES) {
    expect(rule.key).toMatch(ALERT_RULE_KEY_PATTERN);

    if (rule.condition.type === 'notice') {
      expect(rule.condition.code).toMatch(/^network_manager\./);
    } else {
      expect(rule.condition.dataset).toEqual(expect.objectContaining({ kind: 'chart', sourceKey: 'network-manager' }));
    }
  }
});
