import { extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { ProvisionedServerListener } from '../types/provisioning-hooks.types';

/** Who hears of ordered and deleted servers, in the order of the registrations. */
export const PROVISIONED_SERVER_LISTENERS = extensionPoint<ProvisionedServerListener>('provisioning', 'listeners');
