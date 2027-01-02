import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type {
  ContainerAddressesApi,
  ContainerExecApi,
  ContainerFilesApi,
  ContainerImagesApi,
  ContainerLogsApi,
  ContainerNetworksApi,
  ContainersApi,
  ContainerStatusApi,
} from './containers.types';

/**
 * What the area `containers` offers to other areas of the agent manager. The interfaces use streams and buffers of Node,
 * which is why they are not in its `api` part. Contributors get the smaller `AGENT_CONTAINERS`.
 */
export const CONTAINERS = areaApi<ContainersApi>('containers', 1, 'containers');
export const CONTAINER_EXEC = areaApi<ContainerExecApi>('containers', 1, 'exec');
export const CONTAINER_FILES = areaApi<ContainerFilesApi>('containers', 1, 'files');
export const CONTAINER_STATUS = areaApi<ContainerStatusApi>('containers', 1, 'status');
export const CONTAINER_IMAGES = areaApi<ContainerImagesApi>('containers', 1, 'images');
export const CONTAINER_NETWORKS = areaApi<ContainerNetworksApi>('containers', 1, 'networks');
export const CONTAINER_LOGS = areaApi<ContainerLogsApi>('containers', 1, 'logs');
export const CONTAINER_ADDRESSES = areaApi<ContainerAddressesApi>('containers', 1, 'addresses');
