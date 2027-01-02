import { contributorApi } from '@forepath/shared/shared/util-contributor-contract';

import type { ContainerManagerApi } from './container-manager.api';

export const CONTAINER_MANAGER_API = contributorApi<ContainerManagerApi>('container-manager');
export type {
  ContainerHostsApi,
  ContainerManagerApi,
  ContainerProjectsApi,
  ContainerSwarmsApi,
} from './container-manager.api';
export * from './constants/container-manager-console.constants';
export * from './constants/container-manager-extensions.constants';
export * from './constants/container-manager.constants';
export * from './types/container-hosts.types';
export * from './types/container-projects.types';
export * from './types/container-manager-console.types';
export * from './types/swarm-stacks.types';
export * from './types/swarms.types';
export * from './utils/stack-volumes.utils';
