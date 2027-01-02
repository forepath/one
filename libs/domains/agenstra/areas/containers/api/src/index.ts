import { areaApi, areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { HostIsolationApi } from './containers.api';

export const HOST_ISOLATION = areaApi<HostIsolationApi>('containers', 1, 'host-isolation');
/** The connection to Docker inside this area. Only tests against a real host replace it. */
export const CONTAINER_RUNTIME = areaToken<unknown>('containers', 'runtime');
export type { HostIsolationApi } from './containers.api';
export * from './constants/container-naming.constants';
export * from './constants/isolation.constants';
export * from './types/isolation.types';
export * from './utils/container-naming.utils';
export * from './utils/isolation-levels.utils';
export * from './utils/isolation-request.utils';
export * from './utils/isolation-resolution-error.utils';
export * from './utils/isolation-runtimes.utils';
