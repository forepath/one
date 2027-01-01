import { customerTaskServiceLink } from '../../overview/dashboard-home/customer-task.presenters';
import type { CustomerTaskPresenters } from '../../overview/dashboard-home/customer-task.types';

import { ALERTS_TAB_ID } from './alert-manager.constants';
import { alertValueText, localizedRuleName } from './alert-manager.labels';

/** Running alerts among "Today's tasks" of the dashboard. */
export function alertTaskPresenters(locale: string): CustomerTaskPresenters {
  return {
    'alert-manager.firing': {
      title: ({ params }) => {
        const german = params['ruleNameDe'];
        const alert = localizedRuleName(String(params['ruleName'] ?? ''), german ? String(german) : null, locale);
        const service = String(params['name'] ?? '');

        return $localize`:@@featureAlerts-taskFiring:Check the alert "${alert}:alert:" on ${service}:service:`;
      },
      meta: ({ params: { value, unit } }) =>
        typeof value === 'number' ? alertValueText(value, unit ? String(unit) : null) : '',
      link: (task) => customerTaskServiceLink(task, ALERTS_TAB_ID),
    },
  };
}
