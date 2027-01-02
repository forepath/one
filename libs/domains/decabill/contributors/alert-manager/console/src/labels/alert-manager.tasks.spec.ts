import type { CustomerTaskRecord } from '@forepath/decabill/frontend/util-contributor-host';

import { alertTaskPresenters } from './alert-manager.tasks';

describe('alertTaskPresenters', () => {
  it('words running alerts as tasks of the dashboard', () => {
    const task = {
      type: 'alert-manager.firing',
      params: {
        ruleName: 'CPU high',
        ruleNameDe: 'CPU hoch',
        value: 97,
        unit: 'percent',
        name: 'web-1',
        subscriptionId: 'sub-1',
        serviceItemId: 'item-1',
      },
    } as unknown as CustomerTaskRecord;
    const words = alertTaskPresenters()['alert-manager.firing'];

    expect(words.title(task)).toBe('Check the alert "CPU high" on web-1');
    expect(alertTaskPresenters('de')['alert-manager.firing'].title(task)).toContain('CPU hoch');
    expect(words.meta?.(task)).toBe('97%');
    expect(words.link(task)).toBe('/subscriptions/sub-1/services/item-1/alert-manager');
  });
});
