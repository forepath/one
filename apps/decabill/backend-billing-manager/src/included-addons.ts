import type { Registration } from '@forepath/shared/backend/util-contributors';

/**
 * Add-ons that are compiled in. The list is empty on purpose: the billing manager is open source and works without
 * them. The build puts the list of our images here, see `webpack.config.cjs`.
 */
export const INCLUDED_ADDONS: readonly Registration[] = [];
