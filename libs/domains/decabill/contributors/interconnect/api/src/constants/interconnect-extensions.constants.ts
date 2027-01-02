import { extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { InterconnectUseRelease } from '../types/interconnect-extensions.types';

export const INTERCONNECT_USE_RELEASES = extensionPoint<InterconnectUseRelease>('interconnect', 'use-release');
