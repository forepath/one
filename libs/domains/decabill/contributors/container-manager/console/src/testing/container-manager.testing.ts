import type { ContainerManagerResourcesResponse } from '../types/container-manager.types';

/** Small resource listing shared by the Container Manager specs. */
export const RESOURCES: ContainerManagerResourcesResponse = {
  composeProjects: [
    {
      name: 'shop',
      workingDir: '/srv/shop',
      configFiles: [],
      services: ['web'],
      containerIds: ['ctr-1'],
      runningCount: 1,
      volumeNames: ['shop_data'],
      networkIds: ['net-1'],
    },
  ],
  containers: [
    {
      id: 'ctr-1',
      name: 'shop-web-1',
      image: 'nginx',
      imageId: 'sha256:img',
      state: 'running',
      status: 'Up 2 hours',
      createdAt: null,
      stats: null,
      composeProject: 'shop',
    },
  ],
  images: [{ id: 'sha256:img', tags: ['nginx:latest'], sizeBytes: 1, createdAt: null, containerIds: ['ctr-1'] }],
  volumes: [
    { name: 'shop_data', driver: 'local', mountpoint: null, createdAt: null, composeProject: 'shop', containerIds: [] },
  ],
  networks: [
    {
      id: 'net-1',
      name: 'shop_default',
      driver: 'bridge',
      scope: 'local',
      internal: false,
      builtin: false,
      subnets: [],
      gateways: [],
      composeProject: 'shop',
      containerIds: ['ctr-1'],
    },
  ],
  collectedAt: '2026-12-14T12:00:00.000Z',
};
