import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import { Test, type TestingModule } from '@nestjs/testing';

import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import containers from '../containers.area';
import { ContainerAddressesService } from '../services/container-addresses.service';
import { ContainerCommandService } from '../services/container-command.service';
import { ContainerCreationService } from '../services/container-creation.service';
import { ContainerEnvironmentService } from '../services/container-environment.service';
import { ContainerFilesService } from '../services/container-files.service';
import { ContainerHostService } from '../services/container-host.service';
import { ContainerImagesService } from '../services/container-images.service';
import { ContainerLifecycleService } from '../services/container-lifecycle.service';
import { ContainerLogsService } from '../services/container-logs.service';
import { ContainerNetworksService } from '../services/container-networks.service';
import { ContainerStatusService } from '../services/container-status.service';
import { ContainerStreamsService } from '../services/container-streams.service';
import { ContainerUpdateService } from '../services/container-update.service';
import { EgressGuardContainersService } from '../services/egress-guard-containers.service';
import { MicrovmProbeService } from '../services/microvm-probe.service';
import { ProbeContainersService } from '../services/probe-containers.service';
import { RuntimeProbeService } from '../services/runtime-probe.service';
import { WorkloadExecService } from '../services/workload-exec.service';

const SERVICES = [
  ContainerAddressesService,
  ContainerCommandService,
  ContainerCreationService,
  ContainerEnvironmentService,
  ContainerFilesService,
  ContainerHostService,
  ContainerImagesService,
  ContainerLifecycleService,
  ContainerLogsService,
  ContainerNetworksService,
  ContainerStatusService,
  ContainerStreamsService,
  ContainerUpdateService,
  EgressGuardContainersService,
  MicrovmProbeService,
  ProbeContainersService,
  RuntimeProbeService,
  WorkloadExecService,
];

type Union<T> = (T extends unknown ? (value: T) => void : never) extends (value: infer R) => void ? R : never;
type Instance = InstanceType<(typeof SERVICES)[number]>;
/** The public methods of all services, as if they were one. */
export type ContainerServices = Union<
  Instance extends infer T ? (T extends unknown ? { [K in keyof T]: T[K] } : never) : never
>;

/** The services of the area, wired like in the application, with another connection to Docker. */
export async function createContainersModule(docker: unknown): Promise<TestingModule> {
  const { providers = [], provides = [] } = containers;

  return Test.createTestingModule({
    providers: [
      ...providers,
      CONTAINERS_SETTINGS.provider,
      ...provides.flatMap(({ token, implementation }) => [
        implementation,
        { provide: token as string, useExisting: implementation },
      ]),
    ],
  })
    .overrideProvider(CONTAINER_RUNTIME)
    .useValue(docker)
    .compile();
}

/** All services in one object, so that a test only names the method. Spies reach the service that has the method. */
export async function createContainerServices(docker: unknown): Promise<ContainerServices> {
  const moduleRef = await createContainersModule(docker);
  const services = SERVICES.map((service) => moduleRef.get<Record<string, unknown>>(service));
  const ownerOf = (name: string): Record<string, unknown> | undefined =>
    services.find((service) => typeof service[name] === 'function');

  return new Proxy({} as ContainerServices, {
    get: (_target, name: string) => {
      const owner = ownerOf(name);
      const method = owner?.[name] as ((...args: unknown[]) => unknown) | undefined;

      return method && !(jest.isMockFunction as (value: unknown) => boolean)(method) ? method.bind(owner) : method;
    },
    set: (_target, name: string, value: unknown) => {
      const owner = ownerOf(name);

      if (owner) {
        // A spy calls what it replaced, which has to keep its service.
        owner[name] = value;
      }

      return owner !== undefined;
    },
  });
}
