import { CONTAINER_RUNTIME, HOST_ISOLATION } from '@agenstra/containers-api';
import {
  CONTAINER_ADDRESSES,
  CONTAINER_EXEC,
  CONTAINER_FILES,
  CONTAINER_IMAGES,
  CONTAINER_LOGS,
  CONTAINER_NETWORKS,
  CONTAINER_STATUS,
  CONTAINERS,
  defineAgenstraArea,
} from '@forepath/agenstra/backend/util-contributor-host';
import { provideApi } from '@forepath/shared/backend/util-contributors';
import Docker = require('dockerode');

import { CONTAINERS_SETTINGS } from './constants/containers.settings';
import { IsolationController } from './controllers/isolation.controller';
import { ContainerAddressesService } from './services/container-addresses.service';
import { ContainerCommandService } from './services/container-command.service';
import { ContainerCreationService } from './services/container-creation.service';
import { ContainerEnvironmentService } from './services/container-environment.service';
import { ContainerExecApiService } from './services/container-exec-api.service';
import { ContainerFilesService } from './services/container-files.service';
import { ContainerHostService } from './services/container-host.service';
import { ContainerImagesService } from './services/container-images.service';
import { ContainerLifecycleService } from './services/container-lifecycle.service';
import { ContainerLogsService } from './services/container-logs.service';
import { ContainerNetworksService } from './services/container-networks.service';
import { ContainerStatusService } from './services/container-status.service';
import { ContainerStreamsService } from './services/container-streams.service';
import { ContainerUpdateService } from './services/container-update.service';
import { ContainersApiService } from './services/containers-api.service';
import { EgressGuardContainersService } from './services/egress-guard-containers.service';
import { IsolationCapabilitiesService } from './services/isolation-capabilities.service';
import { IsolationLevelProbesService } from './services/isolation-level-probes.service';
import { MicrovmProbeService } from './services/microvm-probe.service';
import { ProbeContainersService } from './services/probe-containers.service';
import { RuntimeProbeService } from './services/runtime-probe.service';
import { WorkloadExecService } from './services/workload-exec.service';

export default defineAgenstraArea({
  key: 'containers',
  provides: [
    provideApi(CONTAINERS, ContainersApiService),
    provideApi(CONTAINER_EXEC, ContainerExecApiService),
    provideApi(CONTAINER_FILES, ContainerFilesService),
    provideApi(CONTAINER_STATUS, ContainerStatusService),
    provideApi(CONTAINER_IMAGES, ContainerImagesService),
    provideApi(CONTAINER_NETWORKS, ContainerNetworksService),
    provideApi(CONTAINER_LOGS, ContainerLogsService),
    provideApi(CONTAINER_ADDRESSES, ContainerAddressesService),
    provideApi(HOST_ISOLATION, IsolationCapabilitiesService),
  ],
  settings: CONTAINERS_SETTINGS,
  controllers: [IsolationController],
  providers: [
    { provide: CONTAINER_RUNTIME, useFactory: () => new Docker({ socketPath: '/var/run/docker.sock' }) },
    ContainerCommandService,
    ContainerCreationService,
    ContainerEnvironmentService,
    ContainerHostService,
    ContainerLifecycleService,
    ContainerStreamsService,
    ContainerUpdateService,
    EgressGuardContainersService,
    IsolationLevelProbesService,
    MicrovmProbeService,
    ProbeContainersService,
    RuntimeProbeService,
    WorkloadExecService,
  ],
});
