import type { SwarmActor } from '@decabill/container-manager-api';
import { ConflictException, Injectable } from '@nestjs/common';

import { SWARM_SERVICES_SCRIPT } from '../../constants/swarm-scripts.constants';
import type { SwarmLogsDto, SwarmServicesDto } from '../../dto/container-swarm.dto';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import { clipLogOutput } from '../../utils/docker/container-logs.utils';
import { serviceObjectId } from '../../utils/swarms/stack-checks.utils';
import {
  swarmServiceLogsScript,
  swarmServiceRestartScript,
  swarmServiceScaleScript,
} from '../../utils/swarms/swarm-service-scripts.utils';
import { parseSwarmServices } from '../../utils/swarms/swarm-services.utils';
import { swarmServiceSpecScript } from '../../utils/volumes/volume-scripts.utils';
import { ContainerSwarmAccessService } from '../swarms/container-swarm-access.service';
import { ContainerSwarmEventsService } from '../swarms/container-swarm-events.service';
import { ContainerSwarmQueriesService } from '../swarms/container-swarm-queries.service';
import { ContainerSwarmVolumeEffectsService } from '../volumes/container-swarm-volume-effects.service';

import { ContainerSwarmManagerCommandsService } from './container-swarm-manager-commands.service';
import { ContainerSwarmStackFilesService } from './container-swarm-stack-files.service';

const DEFAULT_LOG_TAIL = 200;
const MAX_LOG_TAIL = 500;

/** Running services of the stacks. */
@Injectable()
export class ContainerSwarmStackServicesService {
  constructor(
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly events: ContainerSwarmEventsService,
    private readonly swarmAccess: ContainerSwarmAccessService,
    private readonly queries: ContainerSwarmQueriesService,
    private readonly volumeEffects: ContainerSwarmVolumeEffectsService,
    private readonly managerCommands: ContainerSwarmManagerCommandsService,
    private readonly stackFiles: ContainerSwarmStackFilesService,
  ) {}

  async listServices(swarmId: string, actor: SwarmActor): Promise<SwarmServicesDto> {
    const swarm = await this.swarmAccess.access(swarmId, actor);
    const collectedAt = new Date().toISOString();

    if (!swarm.clusterId) return { services: [], collectedAt };

    const result = await this.managerCommands.onManager(swarm, SWARM_SERVICES_SCRIPT);
    const stacks = new Map((await this.stacks.listBySwarmId(swarmId)).map((stack) => [stack.name, stack]));

    return {
      services: parseSwarmServices(result.stdout ?? '').map((service) => {
        const stack = stacks.get(service.stack ?? '');

        return { ...service, owner: stack ? this.queries.ownerOf(stack) : null };
      }),
      collectedAt,
    };
  }

  /** Until the next deploy of the stack, whose file has the lasting number. */
  async scaleService(swarmId: string, serviceId: string, replicas: number, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const id = serviceObjectId(serviceId);

    await this.assertServiceChange(swarm, id, replicas);
    await this.managerCommands.onManager(swarm, swarmServiceScaleScript(id, replicas));
    await this.events.requested(swarm, actor, 'service', 'scale', id, { replicas });
  }

  async restartService(swarmId: string, serviceId: string, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const id = serviceObjectId(serviceId);

    await this.assertServiceChange(swarm, id, null);
    await this.managerCommands.onManager(swarm, swarmServiceRestartScript(id));
    await this.events.requested(swarm, actor, 'service', 'restart', id);
  }

  async serviceLogs(
    swarmId: string,
    serviceId: string,
    tail: number | undefined,
    actor: SwarmActor,
  ): Promise<SwarmLogsDto> {
    const swarm = await this.swarmAccess.access(swarmId, actor);
    const id = serviceObjectId(serviceId);
    const lines =
      Number.isFinite(tail) && (tail as number) >= 1
        ? Math.min(Math.trunc(tail as number), MAX_LOG_TAIL)
        : DEFAULT_LOG_TAIL;
    // Logs may hold anything an application prints: not kept in the agent's history.
    const result = await this.managerCommands.onManager(swarm, swarmServiceLogsScript(id, lines), { sensitive: true });

    return { serviceId: id, ...clipLogOutput(result.stdout ?? ''), tail: lines, collectedAt: new Date().toISOString() };
  }

  private async assertServiceChange(swarm: ContainerSwarmEntity, id: string, replicas: number | null): Promise<void> {
    const { stdout } = await this.managerCommands.onManager(swarm, swarmServiceSpecScript(id));
    let spec: unknown = null;

    try {
      spec = JSON.parse((stdout ?? '').trim());
    } catch {
      // Handled below: what cannot be read is not changed.
    }

    if (!spec) throw new ConflictException('The service cannot be read');

    const stackName = (spec as { Labels?: Record<string, string> }).Labels?.['com.docker.stack.namespace'];
    const stack = (await this.stacks.listBySwarmId(swarm.id)).find(({ name }) => name === stackName);

    if (stack) this.stackFiles.assertNotOwned(stack);

    await this.volumeEffects.assertServiceChange(swarm, spec, replicas);
  }
}
