import { modulePage } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorQuickSearchKinds } from '@forepath/shared/frontend/util-contributor-ui';

import { ALERT_CHANNELS_PAGE_ID, ALERT_PRESETS_PAGE_ID } from '../constants/alert-manager.constants';

/** Alert channels and presets in the quick search. */
export function alertQuickSearch(): ContributorQuickSearchKinds {
  return {
    'alert-manager.channel': {
      label: $localize`:@@alert-manager-navChannels:Alert channels`,
      icon: 'bell',
      link: modulePage(ALERT_CHANNELS_PAGE_ID),
    },
    'alert-manager.preset': {
      label: $localize`:@@alert-manager-navPresets:Alert presets`,
      icon: 'bell',
      link: modulePage(ALERT_PRESETS_PAGE_ID),
    },
  };
}
