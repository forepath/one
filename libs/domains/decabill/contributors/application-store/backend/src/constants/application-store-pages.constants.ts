import type { AddonNavigationEntryDefinition } from '@forepath/decabill/backend/util-contributor-host';

import {
  APP_STORE_DISPLAY_NAME,
  APP_STORE_INSTALLATIONS_ENTRY_ID,
  APP_STORE_NAVIGATION_ENTRY_ID,
  APP_STORE_NAVIGATION_ICON,
  APP_STORE_REPOSITORIES_ENTRY_ID,
} from './application-store.constants';

const STORE = {
  id: APP_STORE_NAVIGATION_ENTRY_ID,
  label: APP_STORE_DISPLAY_NAME,
  icon: APP_STORE_NAVIGATION_ICON,
  order: 90,
} as const;
const INSTALLATIONS = {
  id: APP_STORE_INSTALLATIONS_ENTRY_ID,
  label: 'Applications',
  icon: 'boxes',
  order: 91,
} as const;

export const APP_STORE_PAGES: readonly AddonNavigationEntryDefinition[] = [
  { ...STORE, area: 'customer' },
  { ...INSTALLATIONS, area: 'customer' },
  { ...STORE, area: 'admin' },
  { ...INSTALLATIONS, area: 'admin' },
  { id: APP_STORE_REPOSITORIES_ENTRY_ID, area: 'admin', label: 'Template repositories', icon: 'git', order: 92 },
];
