import { defineAgenstraAreaUi } from '@forepath/agenstra/frontend/util-contributor-host';

import { providerNotices } from './labels/provider.notices';

/** Words for the notices of providers. Each area has those for its own events. */
export default defineAgenstraAreaUi({
  key: 'notifications',
  displayName: () => $localize`:@@notifications-name:Notifications`,
  notices: providerNotices,
});
