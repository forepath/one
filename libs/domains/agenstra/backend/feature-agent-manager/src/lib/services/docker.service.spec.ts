import {
  CONTAINER_ADDRESSES,
  CONTAINER_EXEC,
  CONTAINER_FILES,
  CONTAINER_IMAGES,
  CONTAINER_LOGS,
  CONTAINER_NETWORKS,
  CONTAINER_STATUS,
  CONTAINERS,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Test } from '@nestjs/testing';

import { DockerService } from './docker.service';

const OFFERS: Record<string, string[]> = {
  [CONTAINERS]: [
    'createContainer',
    'getEnvironmentApplyStrategy',
    'updateContainer',
    'startContainer',
    'stopContainer',
    'restartContainer',
    'deleteContainer',
    'removeContainersByImageNameSubstring',
    'renameContainerIfNeeded',
    'getContainerEnvironmentMap',
    'createEgressGuardContainer',
  ],
  [CONTAINER_EXEC]: ['sendCommandToContainer', 'startStreamingExec', 'execCommandStream', 'collectExecStdout'],
  [CONTAINER_FILES]: ['readFileFromContainer', 'readFileBytesFromContainer', 'putFilesIntoContainer'],
  [CONTAINER_STATUS]: [
    'getContainerStatus',
    'getContainerStats',
    'inspectContainerSummary',
    'listContainersByLabel',
    'hasWorkspaceContextMount',
  ],
  [CONTAINER_IMAGES]: ['ensureImageExists', 'getImageId'],
  [CONTAINER_NETWORKS]: ['ensureNetworkExists', 'createNetwork', 'deleteNetwork'],
  [CONTAINER_LOGS]: ['getContainerLogs', 'getContainerLogsSince'],
  [CONTAINER_ADDRESSES]: ['getContainerHomeDirectory', 'resolveContainerHttpBaseUrl'],
};

describe('DockerService', () => {
  it.each(Object.entries(OFFERS).flatMap(([token, names]) => names.map((name) => [token, name] as const)))(
    'asks %s for %s and passes everything on',
    async (token, name) => {
      const answer = {};
      const method = jest.fn().mockReturnValue(answer);
      const moduleRef = await Test.createTestingModule({
        providers: [
          DockerService,
          ...Object.keys(OFFERS).map((provide) => ({ provide, useValue: provide === token ? { [name]: method } : {} })),
        ],
      }).compile();
      const service = moduleRef.get<Record<string, (...args: unknown[]) => unknown>>(DockerService);
      const args = ['c1', 'two', 'three', 'four', 'five'].slice(0, service[name].length);

      expect(service[name](...args)).toBe(answer);
      expect(method).toHaveBeenCalledWith(...args);
    },
  );
});
