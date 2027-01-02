import type { AddonNavigationEntryDefinition } from '@forepath/decabill/backend/util-contributor-host';

import { INTERCONNECT_NAVIGATION_ENTRY_ID, INTERCONNECT_NAVIGATION_ICON } from './interconnect.constants';

const PAGE = {
  id: INTERCONNECT_NAVIGATION_ENTRY_ID,
  label: 'Networks',
  icon: INTERCONNECT_NAVIGATION_ICON,
  order: 100,
} as const;

/** The networks of a customer, and those of all customers for administrators. */
export const INTERCONNECT_PAGES: readonly AddonNavigationEntryDefinition[] = [
  { ...PAGE, area: 'customer' },
  { ...PAGE, area: 'admin' },
];
