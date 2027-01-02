import type { SwarmActor } from '@decabill/container-manager-api';
import { ConflictException, Injectable, Logger } from '@nestjs/common';

import {
  SWARM_NOTICE_RECOVERED,
  SWARM_NOTICE_UNREACHABLE,
  SWARM_RECOVERY_CONFIRM_CODE,
  SWARM_RECOVERY_REFUSED_CODE,
} from '../../constants/container-swarm.constants';
import {
  SWARM_RECOVER_NOT_STARTED_EXIT_CODE,
  SWARM_RECOVER_PENDING_EXIT_CODE,
  SWARM_RECOVER_WORKING_EXIT_CODE,
  UNREACHABLE_EXIT_CODE,
} from '../../constants/swarm-exit-codes.constants';
import type { SwarmRecoveryRefusal } from '../../constants/swarm-recovery.constants';
import {
  SWARM_DOCKER_NOT_RESTARTED,
  SWARM_HOST_STATUS_SCRIPT,
  SWARM_RECOVERED_SCRIPT,
} from '../../constants/swarm-scripts.constants';
import type { SwarmRecoveryDto, SwarmRecoveryRequestDto } from '../../dto/container-swarm.dto';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';
import type { SwarmHostLook, SwarmHostStatus } from '../../types/swarm-state.types';
import type { SwarmServer } from '../../types/swarms.types';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { isFormerManager, recoveryRefusal } from '../../utils/swarms/swarm-managers.utils';
import { swarmReconnectScript, swarmRecoverScript } from '../../utils/swarms/swarm-recovery-scripts.utils';
import { parseSwarmHostStatus } from '../../utils/swarms/swarm-state.utils';
import { confirmation } from '../../utils/volumes/volume-answers.utils';
import { serverLabel } from '../../utils/volumes/volume-hosts.utils';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

/** A server that does not answer within this time counts as gone for the page and the request. */
const LOOK_TIMEOUT_MS = 15_000;
/** Time for the leader to be looked for, the start itself, the election and the restart of Docker. */
const RECOVER_TIMEOUT_MS = 6 * 60_000;
/** More than the script waits itself. */
const RECONNECT_TIMEOUT_MS = 120_000;
/** The chosen server went away in between, or has no leader yet: it is asked again. */
const RECOVER_RETRY_MS = 15_000;
/** After that time since the request, a server that does not get it done is given up. Nothing stays locked. */
const RECOVER_LIMIT_MS = 10 * 60_000;
const REFUSALS: Record<SwarmRecoveryRefusal, string> = {
  working: 'A manager reaches the others: the swarm works or comes back by itself',
  enough_managers: 'Enough managers answer to continue on their own',
  no_manager: 'No manager answers that could start the swarm again',
  recovering: 'The swarm is being recovered already',
};

/** Was a manager as far as Decabill knows; one that is being demoted still is. */
function wasManager(node: ContainerSwarmNodeEntity): boolean {
  return (node.actualRole ?? node.role) === 'manager';
}

/** Docker ids of the servers that answered and are still in the swarm; former managers have to join again first. */
function reconnecting(looks: readonly SwarmHostLook[], chosen: ContainerSwarmNodeEntity): string[] {
  return looks.flatMap(({ node, status }) =>
    node.dockerNodeId &&
    (node.id === chosen.id || (status?.own && !status.isManager && !isFormerManager(node) && node.state !== 'leaving'))
      ? [node.dockerNodeId]
      : [],
  );
}

/** Docker ids of the managers Decabill knows. */
function recorded(looks: readonly SwarmHostLook[]): string[] {
  return looks.flatMap(({ node }) => (wasManager(node) && node.dockerNodeId ? [node.dockerNodeId] : []));
}

/** Answers as a manager of this swarm. */
function manages({ status }: SwarmHostLook): boolean {
  return !!status?.own && status.isManager;
}

function describe(swarm: ContainerSwarmEntity, looks: readonly SwarmHostLook[]): SwarmRecoveryDto {
  // Another server can only be chosen while that one does not answer any more.
  const running =
    swarm.state === 'recovering' && looks.some(({ node, status }) => node.reason === 'recovering' && status);
  const leads = looks.filter((look) => manages(look) && look.status?.hasLeader);
  // Former managers that go on as a swarm of their own count for nothing until somebody chooses one of them.
  const apart = leads.length > 0 && leads.every(({ node }) => isFormerManager(node));
  const reason = running
    ? 'recovering'
    : apart
      ? null
      : recoveryRefusal(
          looks.flatMap(({ status }) => (status ? [status] : [])),
          recorded(looks),
        );
  const managers = looks
    .filter((look) => manages(look) || (wasManager(look.node) && !look.status))
    .map((look) => ({
      nodeId: look.node.id,
      name: serverLabel(look.server),
      answers: !!look.status,
      candidate:
        !reason &&
        manages(look) &&
        !!look.node.address &&
        look.node.state !== 'leaving' &&
        (!apart || leads.includes(look)),
    }));
  const state = managers.map(({ nodeId, answers }) => `${nodeId} ${answers}`);
  const possible = managers.some(({ candidate }) => candidate);

  return {
    possible,
    reason: possible ? null : (reason ?? 'no_manager'),
    managers: managers.map((manager) => ({
      ...manager,
      // Stands for this one and exactly these managers in this state.
      confirm: manager.candidate ? confirmation([`swarm ${swarm.id}`, `with ${manager.nodeId}`, ...state]) : null,
    })),
  };
}

function refused(text: string, reason: string): ConflictException {
  return new ConflictException({ message: text, code: SWARM_RECOVERY_REFUSED_CODE, reason });
}

function failureOf(stderr: string | undefined): string {
  const text = (stderr ?? '')
    .replace(/Error response from daemon:\s*/gi, '')
    .trim()
    .slice(-300);

  return text || 'The manager could not start the swarm again';
}

/**
 * A swarm whose managers lost their majority for good starts again with one manager that is left. Only on request: the
 * managers that are missing may know of later changes. They have to leave and join again before they count.
 */
@Injectable()
export class ContainerSwarmRecoveryService {
  private readonly logger = new Logger(ContainerSwarmRecoveryService.name);

  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly events: ContainerSwarmEventsService,
  ) {}

  /** Asks every server that was in the swarm, also those Decabill has as workers. */
  async look(
    swarm: ContainerSwarmEntity,
    nodes: readonly ContainerSwarmNodeEntity[],
    servers: ReadonlyMap<string, SwarmServer>,
  ): Promise<SwarmHostLook[]> {
    return await Promise.all(
      nodes
        .filter((node) => node.dockerNodeId)
        .map(async (node): Promise<SwarmHostLook> => {
          const server = servers.get(node.itemId) ?? null;

          return {
            node,
            server,
            status: server && !server.missing.includes('suspended') ? await this.ask(swarm.id, server) : null,
          };
        }),
    );
  }

  /** What the page shows before somebody decides; asks the servers now. */
  async options(swarm: ContainerSwarmEntity): Promise<SwarmRecoveryDto> {
    if (!swarm.clusterId || !['unreachable', 'recovering'].includes(swarm.state)) {
      return { possible: false, reason: 'working', managers: [] };
    }

    return describe(swarm, await this.lookNow(swarm));
  }

  /** Checks the servers before the caller waits for the running pass: that can take a while. */
  async check(swarm: ContainerSwarmEntity, { nodeId, confirm }: SwarmRecoveryRequestDto): Promise<SwarmHostLook[]> {
    const looks = await this.lookNow(swarm);
    const answer = describe(swarm, looks);

    if (answer.reason) throw refused(REFUSALS[answer.reason], answer.reason);

    const chosen = answer.managers.find((manager) => manager.nodeId === nodeId && manager.candidate);

    if (!chosen) {
      throw refused('This server cannot recover the swarm: it is no manager or does not answer', 'not_possible');
    }

    if (confirm !== chosen.confirm) {
      throw new ConflictException({
        message: 'Recovering a swarm can lose its latest changes: read which managers are given up and confirm',
        code: SWARM_RECOVERY_CONFIRM_CODE,
        recovery: answer,
      });
    }

    return looks;
  }

  /** Only while no pass runs. `nodes`: as they are now, the servers were asked a while ago. The next pass does the work. */
  async begin(
    swarm: ContainerSwarmEntity,
    nodeId: string,
    looks: readonly SwarmHostLook[],
    nodes: readonly ContainerSwarmNodeEntity[],
    actor: SwarmActor,
  ): Promise<void> {
    const asked = new Map(looks.map((look) => [look.node.id, look]));
    const chosen = nodes.find(({ id, dockerNodeId, address }) => id === nodeId && dockerNodeId && address);

    if (!chosen || chosen.state === 'leaving') {
      throw refused('This server cannot recover the swarm any more: it is leaving', 'not_possible');
    }

    const former = nodes.filter((node) => {
      const status = asked.get(node.id)?.status;

      return node.id !== nodeId && node.dockerNodeId && (wasManager(node) || (status?.own && status.isManager));
    });

    for (const node of former) {
      await this.nodes.patch(node.id, {
        // The one chosen before may have started the swarm already. What was marked by an earlier recovery stays marked
        // when this one is given up.
        reason:
          node.reason === 'recovering' || (swarm.state !== 'recovering' && isFormerManager(node))
            ? 'recovery_unfinished'
            : isFormerManager(node)
              ? node.reason
              : 'rejoin_pending',
        leader: false,
        error: null,
        // One that is to leave does so once it answers; removed before that, it could go on as a second swarm.
        ...(node.state === 'leaving' ? { forceRemove: false } : { state: 'unreachable' }),
      });
    }

    await this.nodes.patch(nodeId, { role: 'manager', reason: 'recovering', error: null });
    await this.swarms.patch(swarm.id, { state: 'recovering', error: null });
    await this.events.requested(swarm, actor, 'swarm', 'recover', swarm.id, {
      node: serverLabel(asked.get(nodeId)?.server ?? null),
      managers: former.length,
    });
  }

  /** A pass over a swarm that is being recovered: milliseconds until the next one. */
  async proceed(
    swarm: ContainerSwarmEntity,
    nodes: readonly ContainerSwarmNodeEntity[],
    servers: ReadonlyMap<string, SwarmServer>,
  ): Promise<number> {
    const node = nodes.find((entry) => entry.reason === 'recovering' && entry.dockerNodeId);
    const server = node ? servers.get(node.itemId) : undefined;

    if (!node?.dockerNodeId || !node.address || !server) {
      await this.giveUp(swarm, nodes, 'The server that was to recover the swarm is gone');

      return 0;
    }

    if (server.missing.includes('suspended')) {
      await this.giveUp(swarm, nodes, 'The server that was to recover the swarm is suspended', node);

      return 0;
    }

    // The request was for the state back then: by now the others may be able to go on without this one.
    const looks = await this.look(swarm, nodes, servers);
    const answers = looks.some((look) => look.node.id === node.id && look.status);
    const refusal = recoveryRefusal(
      looks.flatMap(({ status }) => (status ? [status] : [])),
      recorded(looks),
    );
    const othersDecide = refusal === 'working' || refusal === 'enough_managers';

    if (!answers && othersDecide) {
      await this.giveUp(swarm, nodes, REFUSALS[refusal], node);

      return 0;
    }

    // Also the same for every try, as nothing else writes to the node meanwhile.
    const requestedAt = node.updatedAt.getTime();
    const result = answers
      ? await runOnServer(
          this.servers,
          server,
          swarmRecoverScript({
            swarmId: swarm.id,
            nodeId: node.dockerNodeId,
            address: node.address,
            run: requestedAt,
            start: !othersDecide,
          }),
          { timeoutMs: RECOVER_TIMEOUT_MS },
        )
      : { code: UNREACHABLE_EXIT_CODE, stdout: '', stderr: 'The server that was to recover the swarm does not answer' };

    if (result.code === UNREACHABLE_EXIT_CODE || result.code === SWARM_RECOVER_PENDING_EXIT_CODE) {
      if (Date.now() - requestedAt < RECOVER_LIMIT_MS) return RECOVER_RETRY_MS;

      await this.giveUp(swarm, nodes, failureOf(result.stderr), node);

      return 0;
    }

    if (result.code === SWARM_RECOVER_WORKING_EXIT_CODE) {
      // It speaks for the swarm; the others are checked against it one by one.
      await this.events.happened(swarm, 'swarm.recovered', {}, REFUSALS.working);
      await this.nodes.patch(node.id, { reason: null });
      await this.swarms.patch(swarm.id, { state: 'unreachable' });

      return 0;
    }

    if (result.code !== 0 || !(result.stdout ?? '').includes('recovered')) {
      await this.giveUp(
        swarm,
        nodes,
        result.code === SWARM_RECOVER_NOT_STARTED_EXIT_CODE ? REFUSALS.enough_managers : failureOf(result.stderr),
      );

      return 0;
    }

    if (result.stdout?.includes(SWARM_DOCKER_NOT_RESTARTED)) {
      this.logger.warn(`Docker on the manager of the recovered swarm ${swarm.id} could not be restarted`);
    }

    // Until the others have found the new swarm, Docker counts them as lost. The state stays `recovering`: stopped in
    // between, the next pass does all of this again.
    await runOnServer(this.servers, server, swarmReconnectScript(reconnecting(looks, node)), {
      timeoutMs: RECONNECT_TIMEOUT_MS,
    });

    // What was changed last may be missing in the swarm: the stacks are deployed as Decabill has them.
    for (const stack of await this.stacks.listBySwarmId(swarm.id)) {
      if (stack.state !== 'removing') await this.stacks.requeue(stack);
    }

    const name = serverLabel(server);

    await this.events.happened(swarm, 'swarm.recovered', { node: name });
    await this.swarms.patch(swarm.id, { state: 'degraded', rotateTokens: true, error: null });
    await this.nodes.patch(node.id, {
      state: 'ready',
      reason: null,
      error: null,
      actualRole: 'manager',
      leader: true,
    });
    await runOnServer(this.servers, server, SWARM_RECOVERED_SCRIPT);

    for (const { subscriptionId, itemId } of nodes) {
      this.events.resolve({ subscriptionId, itemId }, SWARM_NOTICE_UNREACHABLE);
    }

    this.events.notify(
      { subscriptionId: node.subscriptionId, itemId: node.itemId },
      SWARM_NOTICE_RECOVERED,
      'success',
      { swarmId: swarm.id, swarm: swarm.name, node: name },
      {
        en: `The swarm ${swarm.name} runs again with the manager ${name}. The other managers join again once they answer.`,
        de: `Der Swarm ${swarm.name} läuft wieder mit dem Manager ${name}. Die anderen Manager treten wieder bei, sobald sie antworten.`,
      },
    );

    return 0;
  }

  /**
   * The next pass finds out what is the case, with the managers as before. `unclear`: the chosen server, when Docker may
   * have started the swarm there after all; it then has to join again, or can be chosen once more.
   */
  private async giveUp(
    swarm: ContainerSwarmEntity,
    nodes: readonly ContainerSwarmNodeEntity[],
    error: string,
    unclear?: ContainerSwarmNodeEntity,
  ): Promise<void> {
    await this.events.happened(swarm, 'swarm.recovered', {}, error);

    for (const node of nodes) {
      if (node.reason === 'recovering' || node.reason === 'rejoin_pending') {
        await this.nodes.patch(
          node.id,
          node.id === unclear?.id
            ? { state: 'unreachable', reason: 'recovery_unfinished', leader: false }
            : { reason: null },
        );
      }
    }

    await this.swarms.patch(swarm.id, { state: 'unreachable', error });
  }

  private async lookNow(swarm: ContainerSwarmEntity): Promise<SwarmHostLook[]> {
    const nodes = await this.nodes.listBySwarmIds([swarm.id]);

    return await this.look(swarm, nodes, await this.servers.mapByItemId(nodes));
  }

  private async ask(swarmId: string, server: SwarmServer): Promise<SwarmHostStatus | null> {
    let timer: NodeJS.Timeout | undefined;
    const result = await Promise.race([
      runOnServer(this.servers, server, SWARM_HOST_STATUS_SCRIPT, { timeoutMs: LOOK_TIMEOUT_MS }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), LOOK_TIMEOUT_MS);
        timer.unref?.();
      }),
    ]);

    clearTimeout(timer);

    return result?.code === 0 && result.stdout?.includes('@@swarm')
      ? parseSwarmHostStatus(result.stdout, swarmId)
      : null;
  }
}
