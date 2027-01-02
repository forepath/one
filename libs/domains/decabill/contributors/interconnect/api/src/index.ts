import { contributorApi } from '@forepath/shared/shared/util-contributor-contract';

import type { InterconnectApi } from './interconnect.api';

export const INTERCONNECT_API = contributorApi<InterconnectApi>('interconnect');
export type { InterconnectApi } from './interconnect.api';
export * from './constants/interconnect-extensions.constants';
export * from './types/interconnect-api.types';
export * from './types/interconnect-extensions.types';
