import { CONTAINER_MANAGER_API, type ContainerManagerApi, type OwnedStackInfo } from '@decabill/container-manager-api';
import { Inject, Injectable } from '@nestjs/common';

import { SYSTEM_ACTOR, WAITING_MESSAGES, STEP_TIMEOUT_MS } from '../../constants/app-store-swarm-operations.constants';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import type {
  SwarmOperationPlan,
  SwarmOperationProgress,
  SwarmOperationWork,
} from '../../types/app-store-swarm-operation.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { logTail } from '../../utils/app-store-host.utils';
import { isOutOfReach, blockedBy, sentence } from '../../utils/swarms/app-store-swarm-state.utils';
import { SwarmOperationError } from '../../utils/swarms/swarm-operation-error.utils';
import { AppStorePlannerService } from '../planning/app-store-planner.service';

import { AppStoreSwarmProgressService } from './app-store-swarm-progress.service';

/** The stack of an application: what Docker has of it, and the steps of its updates. */
@Injectable()
export class AppStoreSwarmStacksService {
  constructor(
    private readonly planner: AppStorePlannerService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly progress: AppStoreSwarmProgressService,
  ) {}

  async ownStack({ swarmId, id, project }: AppStoreSwarmInstallation): Promise<OwnedStackInfo | null> {
    return await this.containers.swarms.findOwnedStack(swarmId, this.planner.owner(id), project);
  }

  /**
   * Revision of the stack with the given files. When the stack has them since `progress.base`, a process did this
   * before and stopped: answers about volumes ("start empty") must not be given to Docker a second time.
   */
  async deployOnce(
    { operation, installation }: SwarmOperationWork,
    { composeYaml, envFile: env }: Pick<SwarmOperationPlan, 'composeYaml' | 'envFile'>,
    volumes: SwarmOperationProgress['volumes'] = [],
  ): Promise<number> {
    const stack = await this.ownStack(installation);

    if (
      stack &&
      stack.revision > (operation.progress.base ?? 0) &&
      stack.contentHash === this.containers.swarms.hashFiles(composeYaml, env)
    ) {
      return stack.revision;
    }

    const saved = await this.containers.swarms.deployOwned(
      installation.swarmId,
      this.planner.owner(installation.id),
      { name: installation.project, composeYaml, env, volumes },
      { ...SYSTEM_ACTOR, ...(operation.actorUserId ? { actorUserId: operation.actorUserId } : {}) },
    );

    return saved.revision;
  }

  async stackState({
    operation,
    installation,
    context,
  }: SwarmOperationWork): Promise<
    | { at: 'on_its_way' | 'deployed' }
    | { at: 'waiting'; code: keyof typeof WAITING_MESSAGES; message?: string }
    | { at: 'failed'; message: string }
  > {
    const stack = await this.ownStack(installation);

    if (!stack) return { at: 'failed', message: 'The stack of the application was removed from the swarm.' };

    if (stack.state === 'failed') {
      return { at: 'failed', message: sentence(stack.error ?? 'Docker refused the application') };
    }

    if (stack.state === 'blocked') return { at: 'waiting', ...blockedBy(stack) };

    if (stack.state === 'deployed' && stack.revision >= (operation.progress.revision ?? 0)) return { at: 'deployed' };

    return !context.swarm.started ||
      isOutOfReach(context.swarm) ||
      ['planned', 'starting'].includes(context.swarm.state)
      ? { at: 'waiting', code: 'waiting_swarm' }
      : { at: 'on_its_way' };
  }

  async runningTasks({ swarmId, project }: AppStoreSwarmInstallation): Promise<string[]> {
    const services = (await this.containers.swarms.findRuntime(swarmId, project))?.get(project) ?? [];

    return services.flatMap(({ tasks }) => tasks);
  }

  async runSteps(
    { operation, installation, log }: SwarmOperationWork,
    steps: ReadonlyArray<{ name: string; phase: string; service: string; command: string[] }>,
  ): Promise<void> {
    for (const [index, step] of steps.entries()) {
      const key = `${step.phase}:${index}:${step.name}`;
      const done = operation.progress.steps ?? [];

      if (done.includes(key)) continue;

      // Still this process? Another one must not start the same step beside it.
      await this.progress.save(operation, {});
      log.push(`Update step: ${step.name}`);

      const result = await this.containers.swarms
        .execInService(installation.swarmId, installation.project, step.service, step.command, {
          timeoutMs: STEP_TIMEOUT_MS,
        })
        .catch((error: unknown) => ({ code: 1, stdout: '', stderr: errorMessage(error) }));

      log.push(logTail(result.stdout, 1000));

      if (result.code !== 0) {
        throw new SwarmOperationError('step_failed', `The step "${step.name}" failed: ${logTail(result.stderr, 300)}`);
      }

      await this.progress.save(operation, { steps: [...done, key] });
    }
  }
}
