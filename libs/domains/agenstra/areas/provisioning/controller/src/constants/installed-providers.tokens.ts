import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { ServerProvidersService } from '../services/server-providers.service';

/** All providers, as soon as those from installed packages are loaded. */
export const INSTALLED_PROVIDERS = areaToken<ServerProvidersService>('provisioning', 'installed-providers');
