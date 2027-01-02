import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { SWARM_NOTICE_STACK } from '../../constants/container-swarm.constants';
import {
  SWARM_STACK_FOREIGN_EXIT_CODE,
  SWARM_STACK_STOPPING_EXIT_CODE,
  SWARM_STACK_WAITING_EXIT_CODE,
} from '../../constants/swarm-exit-codes.constants';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import type { StackPreparation } from '../../types/swarm-stacks.types';
import type { SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { Manager, SwarmPass } from '../../types/swarms.types';
import { ComposeUnavailableError } from '../../utils/compose/compose-unavailable-error.utils';
import { ownedStackDeployScript } from '../../utils/swarms/owned-stack-scripts.utils';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { dockerReasonOf, noticeTargetOf, stackOwnerOf } from '../../utils/swarms/swarm-nodes.utils';
import {
  swarmStackDeployScript,
  swarmStackNameScript,
  swarmStackRemoveScript,
} from '../../utils/swarms/swarm-stack-scripts.utils';
import { ContainerSwarmEventsService } from '../swarms/container-swarm-events.service';
import { ContainerSwarmNodeStateService } from '../swarms/container-swarm-node-state.service';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';

import { ContainerSwarmStackPreparationService } from './container-swarm-stack-preparation.service';

const DEPLOY_TIMEOUT_MS = 5 * 60_000;
const STOPPING_LIMIT_MS = 5 * 60_000;

/** Deploys and removes the stacks of a swarm. */
@Injectable()
export class ContainerSwarmStackDeployService {
  constructor(
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly events: ContainerSwarmEventsService,
    private readonly preparation: ContainerSwarmStackPreparationService,
    private readonly nodeState: ContainerSwarmNodeStateService,
  ) {}

  /** True: containers are just stopping, so another look is worth it soon. */
  async deployStacks(pass: SwarmPass, view: SwarmVolumesView): Promise<boolean> {
    const { swarm, manager, observation } = pass;
    let stopping = false;

    for (const stack of await this.stacks.listBySwarmId(swarm.id)) {
      if (stack.state === 'removing') {
        // Never deployed: what has the name in the swarm is somebody else's.
        const result = stack.claimed
          ? await runOnServer(this.servers, manager.server, swarmStackRemoveScript(stack.name, stackOwnerOf(stack)), {
              timeoutMs: DEPLOY_TIMEOUT_MS,
            })
          : { code: 0, stdout: '', stderr: '' };

        if (result.code === 0 || result.code === SWARM_STACK_FOREIGN_EXIT_CODE) {
          await this.stacks.delete(stack.id);

          if (stack.waitingSince) await this.resolveStackNotice(pass);

          await this.events.happened(swarm, 'stack.removed', { stack: stack.name });
        } else if (result.code === SWARM_STACK_STOPPING_EXIT_CODE) {
          stopping =
            (await this.waitForContainers(pass, stack, 'removing', 'Its containers are still stopping')) || stopping;
        } else {
          await this.stacks.setState(stack, 'removing', { error: dockerReasonOf(result) });
        }
      } else if (['pending', 'deploying', 'blocked'].includes(stack.state)) {
        // `deploying` here means the last attempt was interrupted; what blocked it may be over.
        stopping = (await this.deployStack(pass, view, stack)) || stopping;
      } else {
        const stopped = observation.stopped.filter((name) => name.startsWith(`${stack.name}_`));

        if (stopped.join() !== (stack.stoppedServices ?? []).join()) await this.stacks.setStopped(stack.id, stopped);
      }
    }

    return stopping;
  }

  /**
   * Nothing goes on while an old container may still write to a volume. False: it takes too long, the customer was told
   * and the next look is that of the job.
   */
  private async waitForContainers(
    { swarm, manager }: SwarmPass,
    stack: ContainerSwarmStackEntity,
    state: 'removing' | 'blocked',
    text: string,
  ): Promise<boolean> {
    const since = stack.waitingSince ?? new Date();
    const late = Date.now() - since.getTime() >= STOPPING_LIMIT_MS;
    const error = late ? `${text}. This takes longer than usual: stop it on the server if it does not end` : text;

    if (stack.error !== error || stack.state !== state) {
      await this.stacks.setState(stack, state, { error, waitingSince: since });
      await this.events.happened(swarm, `stack.${state}`, { stack: stack.name }, error);

      if (late) {
        this.events.notify(
          noticeTargetOf(manager.node),
          SWARM_NOTICE_STACK,
          'warning',
          { swarmId: swarm.id, swarm: swarm.name, stack: stack.name, waiting: 'true' },
          {
            en: `The stack ${stack.name} in the swarm ${swarm.name} waits for containers that do not stop.`,
            de: `Der Stack ${stack.name} im Swarm ${swarm.name} wartet auf Container, die nicht stoppen.`,
          },
        );
      }
    }

    return !late;
  }

  private async resolveStackNotice({ swarm, nodes }: SwarmPass): Promise<void> {
    if (
      (await this.stacks.listBySwarmId(swarm.id)).some(({ state, waitingSince }) => state === 'failed' || waitingSince)
    )
      return;

    // The manager that reported it may be another one than now.
    this.nodeState.resolveFor(nodes, SWARM_NOTICE_STACK);
  }

  /** Before anything of the stack gets into the swarm. False: the name is taken there, or nobody answers. */
  private async claimName({ swarm, manager }: SwarmPass, stack: ContainerSwarmStackEntity): Promise<boolean> {
    const { code, stdout } = await runOnServer(this.servers, manager.server, swarmStackNameScript(stack.name));
    const answer = (stdout ?? '').trim();

    if (code !== 0 || !['free', 'taken'].includes(answer)) return false;

    if (answer === 'free') {
      await this.stacks.claim(stack);

      return true;
    }

    const error = `A stack named ${stack.name} that Decabill did not deploy already runs in this swarm. Remove it there, or choose another name.`;

    await this.stacks.setState(stack, 'failed', { error });
    await this.events.happened(swarm, 'stack.deployed', { stack: stack.name }, error);

    return false;
  }

  /** Every deploy goes through the preparation: services with local data are pinned and locked before Docker sees them. */
  private async deployStack(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
  ): Promise<boolean> {
    const { swarm, manager } = pass;

    if (!stack.claimed && !(await this.claimName(pass, stack))) return false;

    // Not looked at (compose files cannot be read at the moment): the stack stays as it is, the next pass tries again.
    const isCurrent = async (): Promise<boolean> =>
      (await this.stacks.findByIdAndSwarmId(stack.id, swarm.id))?.revision === stack.revision;
    const prepared = await this.preparation.prepare(pass, view, stack, isCurrent).catch((error: unknown) => {
      if (error instanceof ComposeUnavailableError) return null;

      throw error;
    });

    if (!prepared) return false;

    if ('blocked' in prepared) {
      if (prepared.stopping) return await this.waitForContainers(pass, stack, 'blocked', prepared.blocked);

      if (stack.state === 'blocked' && stack.error === prepared.blocked) return false;

      await this.stacks.setState(stack, 'blocked', { error: prepared.blocked });
      await this.events.happened(swarm, 'stack.blocked', { stack: stack.name }, prepared.blocked);

      return false;
    }

    let error = 'error' in prepared ? prepared.error : null;

    if ('input' in prepared) {
      await this.stacks.setState(stack, 'deploying', { error: null });

      const result = await this.runDeploy(stack, prepared, manager);

      error = result.code === 0 ? null : (dockerReasonOf(result, 1500) ?? 'Docker could not deploy it');

      // Nothing was changed; the other stack may be on its way.
      if (result.code === SWARM_STACK_WAITING_EXIT_CODE) {
        await this.stacks.setState(stack, 'blocked', { error });

        return false;
      }
    }

    if (error) {
      await this.stacks.setState(stack, 'failed', { error });

      // An add-on tells the customer itself what became of its stack.
      if (!stack.ownerModule) {
        this.events.notify(
          noticeTargetOf(manager.node),
          SWARM_NOTICE_STACK,
          'warning',
          { swarmId: swarm.id, swarm: swarm.name, stack: stack.name },
          {
            en: `The stack ${stack.name} could not be deployed to the swarm ${swarm.name}.`,
            de: `Der Stack ${stack.name} konnte nicht im Swarm ${swarm.name} bereitgestellt werden.`,
          },
        );
      }
    } else {
      await this.stacks.setState(stack, 'deployed', { error: null, lastDeployedAt: new Date() });
      await this.stacks.setStopped(stack.id, []);
    }

    if (!error) await this.resolveStackNotice(pass);

    await this.events.happened(swarm, 'stack.deployed', { stack: stack.name }, error);

    return false;
  }

  private async runDeploy(
    stack: ContainerSwarmStackEntity,
    { input, services, owned }: Extract<StackPreparation, { input: string }>,
    manager: Manager,
  ): Promise<Pick<NodeExecResult, 'code' | 'stderr'>> {
    const script = owned
      ? ownedStackDeployScript(stack.name, services, {
          ...owned,
          owner: stackOwnerOf(stack),
        })
      : swarmStackDeployScript(stack.name, services);

    return await runOnServer(this.servers, manager.server, script, {
      input,
      sensitive: true,
      timeoutMs: DEPLOY_TIMEOUT_MS,
    });
  }
}
