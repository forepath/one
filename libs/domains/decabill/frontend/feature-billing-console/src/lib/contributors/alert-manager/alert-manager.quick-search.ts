import type { ModuleQuickSearchKinds } from '../../quick-search/quick-search-kinds.types';
import { modulePage } from '../module-quick-search-links';

import { ALERT_CHANNELS_PAGE_ID, ALERT_PRESETS_PAGE_ID } from './alert-manager.constants';

/** Alert channels and presets in the quick search. */
export const alertQuickSearchKinds = (): ModuleQuickSearchKinds => ({
  'alert-manager.channel': {
    label: $localize`:@@featureAlerts-navChannels:Alert channels`,
    icon: 'bell',
    link: modulePage(ALERT_CHANNELS_PAGE_ID),
  },
  'alert-manager.preset': {
    label: $localize`:@@featureAlerts-navPresets:Alert presets`,
    icon: 'bell',
    link: modulePage(ALERT_PRESETS_PAGE_ID),
  },
});
