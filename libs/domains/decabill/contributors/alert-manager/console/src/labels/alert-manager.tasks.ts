import type { CustomerTaskPresenters } from '@forepath/decabill/frontend/util-contributor-host';

import { alertTaskLink } from '../utils/alert-links.utils';
import { localizedRuleName } from '../utils/alert-rule-name.utils';
import { alertValueText } from '../utils/alert-values.utils';

/** Running alerts among "Today's tasks" of the dashboard. */
export function alertTaskPresenters(locale = $localize.locale ?? 'en'): CustomerTaskPresenters {
  return {
    'alert-manager.firing': {
      title: ({ params }) => {
        const german = params['ruleNameDe'];
        const alert = localizedRuleName(String(params['ruleName'] ?? ''), german ? String(german) : null, locale);
        const service = String(params['name'] ?? '');

        return $localize`:@@alert-manager-taskFiring:Check the alert "${alert}:alert:" on ${service}:service:`;
      },
      meta: ({ params: { value, unit } }) =>
        typeof value === 'number' ? alertValueText(value, unit ? String(unit) : null) : '',
      link: alertTaskLink,
    },
  };
}
