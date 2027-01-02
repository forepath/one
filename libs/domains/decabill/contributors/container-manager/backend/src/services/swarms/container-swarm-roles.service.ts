import { Injectable } from '@nestjs/common';

import { SWARM_STILL_MANAGER_EXIT_CODE, UNREACHABLE_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';
import { SWARM_DEMOTED_SCRIPT } from '../../constants/swarm-scripts.constants';
import { DEMOTION_POLL_MS, RETURN_SLOW_POLL_MS } from '../../constants/swarm-timing.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import type { SwarmObservation } from '../../types/swarm-state.types';
import type { Manager, NextRun, SwarmServer } from '../../types/swarms.types';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { demotionProblem, isDemoting, isFormerManager } from '../../utils/swarms/swarm-managers.utils';
import { swarmDemoteScript, swarmNodeUpdateScript } from '../../utils/swarms/swarm-node-scripts.utils';
import { dockerReasonOf } from '../../utils/swarms/swarm-nodes.utils';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmNodeStateService } from './container-swarm-node-state.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

/** Docker takes up to half a minute to give a new manager its vote; looked for this often, for five minutes. */
const VOTE_POLL_MS = 5_000;
const MAX_VOTE_POLLS = 60;

/** Roles and availability of the servers of a swarm. */
@Injectable()
export class ContainerSwarmRolesService {
  /** By swarm: looks for the votes of new managers. */
  private readonly votePolls = new Map<string, number>();

  constructor(
    private readonly servers: ContainerSwarmServersService,
    private readonly events: ContainerSwarmEventsService,
    private readonly nodeState: ContainerSwarmNodeStateService,
  ) {}

  /**
   * Applies wanted roles (promotions first) and availability. Milliseconds until the next look, null: nothing changed.
   * One manager is demoted at a time, and only while the others keep their majority without it.
   */
  async applyRoles(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    manager: Manager,
    observation: SwarmObservation,
  ): Promise<NextRun> {
    const observed = new Map(observation.nodes.map((node) => [node.dockerNodeId, node]));
    const arriving = nodes.some(
      (node) => node.role === 'manager' && node.state === 'ready' && !observed.get(node.dockerNodeId ?? '')?.voter,
    );
    const votePolls = arriving ? (this.votePolls.get(swarm.id) ?? 0) + 1 : 0;
    let next: NextRun = arriving && votePolls <= MAX_VOTE_POLLS ? VOTE_POLL_MS : null;
    let demoted = false;

    if (arriving) this.votePolls.set(swarm.id, votePolls);
    else this.votePolls.delete(swarm.id);

    for (const node of [...nodes].sort((a, b) => Number(b.role === 'manager') - Number(a.role === 'manager'))) {
      const seen = node.dockerNodeId ? observed.get(node.dockerNodeId) : undefined;

      if (!seen || node.state === 'leaving' || isFormerManager(node)) continue;

      // Docker may have to finish it although the role is the wanted one already.
      const demote = node.role === 'worker' && (seen.role === 'manager' || isDemoting(node));
      const promote = node.role === 'manager' && seen.role === 'worker';
      // `pause` was set by somebody on the server and stays, unless the node shall be drained.
      const availability =
        node.availability !== seen.availability && !(node.availability === 'active' && seen.availability === 'pause')
          ? node.availability
          : undefined;

      if (!demote && !promote && !availability) {
        if (node.reason === 'change_failed') await this.nodeState.change(node, { reason: null, error: null });

        continue;
      }

      if (promote || availability) {
        const result = await runOnServer(
          this.servers,
          manager.server,
          swarmNodeUpdateScript(seen.dockerNodeId, {
            ...(promote ? { role: 'manager' } : {}),
            ...(availability ? { availability } : {}),
          }),
        );

        if (result.code !== 0) {
          await this.nodeState.change(node, { reason: 'change_failed', error: dockerReasonOf(result) });
          continue;
        }

        next = DEMOTION_POLL_MS;
        await this.nodeState.change(node, { reason: null, error: null });
        await this.events.happened(swarm, 'node.changed', {
          node: seen.hostname,
          ...(promote ? { role: 'manager' } : {}),
          ...(availability ? { availability } : {}),
        });
      }

      if (!demote || demoted) {
        if (demote) next = DEMOTION_POLL_MS;

        continue;
      }

      demoted = true;

      const started = seen.role === 'worker';

      // It went away meanwhile and is a manager until it is back; or it has just been made one.
      if (!started && (!seen.ready || !seen.voter)) {
        if (seen.ready) next = DEMOTION_POLL_MS;

        continue;
      }

      const problem = started ? null : demotionProblem(node, nodes, manager, observation);

      if (problem) {
        // A new manager that is to replace it is about to get its vote.
        if (arriving) next = DEMOTION_POLL_MS;
        else await this.nodeState.change(node, { reason: 'change_failed', error: problem });

        continue;
      }

      const server = servers.get(node.itemId) ?? null;
      const outcome = await this.demote(manager, server, seen.dockerNodeId, started);

      if (outcome === 'done') {
        await this.nodeState.change(node, { actualRole: 'worker', leader: false, reason: null, error: null });
        await this.events.happened(swarm, 'node.changed', { node: seen.hostname, role: 'worker' });
      } else if (outcome === 'unreachable') {
        await this.nodeState.change(node, {
          reason: 'change_failed',
          error: 'The server stays a manager until it answers again',
        });
      }

      next = outcome === 'unreachable' ? RETURN_SLOW_POLL_MS : DEMOTION_POLL_MS;
    }

    return next;
  }

  /**
   * Takes the vote of a manager away. Done only when Docker has removed it from the managers and the server itself has
   * stopped being one: switched off in between, it would come back, count as a manager once more and then stop, and the
   * others would miss a vote for good. So a server that goes away before that is made a manager again until it is back.
   */
  async demote(
    manager: Manager,
    server: SwarmServer | null,
    dockerNodeId: string,
    started: boolean,
  ): Promise<'done' | 'pending' | 'unreachable'> {
    // Not even started while the server does not answer.
    if (!started && (!server || (await runOnServer(this.servers, server, 'docker info >/dev/null 2>&1')).code !== 0)) {
      return 'unreachable';
    }

    if ((await runOnServer(this.servers, manager.server, swarmDemoteScript(dockerNodeId))).code !== 0) return 'pending';

    const stopped = server
      ? (await runOnServer(this.servers, server, SWARM_DEMOTED_SCRIPT)).code
      : UNREACHABLE_EXIT_CODE;

    if (stopped === 0) return 'done';

    if (stopped === SWARM_STILL_MANAGER_EXIT_CODE) return 'pending';

    await runOnServer(this.servers, manager.server, swarmNodeUpdateScript(dockerNodeId, { role: 'manager' }));

    return 'unreachable';
  }

  /** The swarm is gone. */
  forget(swarmId: string): void {
    this.votePolls.delete(swarmId);
  }
}
