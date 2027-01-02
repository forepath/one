import { Injectable } from '@nestjs/common';

import { SWARM_NOTICE_STARTED, SWARM_OVERLAY_OVERHEAD } from '../../constants/container-swarm.constants';
import { DEBOUNCE_MS, JOIN_TIMEOUT_MS } from '../../constants/swarm-timing.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';
import type { JoinCandidate, Manager, NextRun, SwarmServer } from '../../types/swarms.types';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { chooseAddressPool } from '../../utils/swarms/swarm-addresses.utils';
import {
  dockerReasonOf,
  lastLineOf,
  noticeTargetOf,
  serverNameOf,
  without,
} from '../../utils/swarms/swarm-nodes.utils';
import { swarmInitScript } from '../../utils/swarms/swarm-setup-scripts.utils';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmJoiningService } from './container-swarm-joining.service';
import { ContainerSwarmLeavingService } from './container-swarm-leaving.service';
import { ContainerSwarmNetworksService } from './container-swarm-networks.service';
import { ContainerSwarmNodeStateService } from './container-swarm-node-state.service';
import { ContainerSwarmPortsService } from './container-swarm-ports.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

/** Creates planned swarms, and sets lost ones back to planned. */
@Injectable()
export class ContainerSwarmStartService {
  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly networks: ContainerSwarmNetworksService,
    private readonly events: ContainerSwarmEventsService,
    private readonly nodeState: ContainerSwarmNodeStateService,
    private readonly ports: ContainerSwarmPortsService,
    private readonly joining: ContainerSwarmJoiningService,
    private readonly leaving: ContainerSwarmLeavingService,
  ) {}

  /** Planned swarm: created once two assigned servers are ready and one of them is a manager. */
  async start(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<NextRun> {
    await this.leaving.dropUnjoined(swarm, nodes, servers);

    const staying = nodes.filter((node) => node.state !== 'leaving');
    const enough = (entries: ReadonlyArray<Pick<Manager, 'node'>>): boolean =>
      entries.length >= 2 && entries.some((entry) => entry.node.role === 'manager');
    // Nothing on the servers changes (not even the network) before the swarm can really start.
    const equipped = staying.filter((node) => servers.get(node.itemId)?.missing.length === 0);
    const waiting = await this.joining.waitForServers(
      swarm,
      staying,
      servers,
      enough(equipped.map((node) => ({ node }))),
    );

    if (!enough(waiting)) {
      await this.backToPlanned(swarm);

      return null;
    }

    const candidates = await this.joining.probeAll(swarm, waiting, null);

    if (!enough(candidates)) {
      await this.backToPlanned(swarm);

      return null;
    }

    const mtu = (await this.networks.getMtu(swarm.networkId)) - SWARM_OVERLAY_OVERHEAD;
    const pool = chooseAddressPool([
      ...(await this.networks.listReservedCidrs(swarm.networkId)),
      ...candidates.flatMap((candidate) => candidate.probe.cidrs),
    ]);

    if (!pool) {
      await this.swarms.patch(swarm.id, {
        state: 'failed',
        error: 'No private address range is free on all servers',
      });

      return null;
    }

    await this.swarms.patch(swarm.id, { state: 'starting', error: null });

    await this.ports.openPorts(swarm, candidates);

    const reachable = await this.joining.withPolicy(candidates);

    // The others join once their servers have the policy too.
    if (!enough(reachable)) return this.joining.nextPolicyPoll(swarm.id, without(candidates, reachable));

    this.joining.forget(swarm.id);

    const first = reachable.find((candidate) => candidate.node.role === 'manager') as JoinCandidate;
    const before = first.node.reason;

    await this.nodeState.change(first.node, {
      state: 'joining',
      reason: null,
      error: null,
      address: first.member.address,
    });

    const result = await runOnServer(
      this.servers,
      first.server,
      swarmInitScript({ swarmId: swarm.id, address: first.member.address, pool, mtu }),
      { timeoutMs: JOIN_TIMEOUT_MS },
    );
    const [clusterId, dockerNodeId] = lastLineOf(result).split(' ');

    if (result.code !== 0 || !clusterId || !dockerNodeId) {
      await this.nodeState.failNode(swarm, first, 'join_failed', dockerReasonOf(result), before);
      await this.swarms.patch(swarm.id, { state: 'planned', error: dockerReasonOf(result) });

      return null;
    }

    await this.swarms.patch(swarm.id, { clusterId, addressPool: pool, mtu, startedAt: new Date(), error: null });
    await this.nodeState.markJoined(first, dockerNodeId);
    await this.events.happened(swarm, 'swarm.start', { node: serverNameOf(first.server), addressPool: pool });
    this.events.notify(
      noticeTargetOf(first.node),
      SWARM_NOTICE_STARTED,
      'success',
      { swarmId: swarm.id, swarm: swarm.name },
      {
        en: `The swarm ${swarm.name} was created.`,
        de: `Der Swarm ${swarm.name} wurde erstellt.`,
      },
    );

    return DEBOUNCE_MS;
  }

  async resetToPlanned(swarm: ContainerSwarmEntity): Promise<void> {
    await this.swarms.patch(swarm.id, {
      state: 'planned',
      clusterId: null,
      networksReady: false,
      addressPool: null,
      mtu: null,
      rotateTokens: false,
      publishedPorts: [],
      startedAt: null,
      error: null,
    });

    for (const stack of await this.stacks.listBySwarmId(swarm.id)) {
      if (stack.state === 'removing') await this.stacks.delete(stack.id);
    }

    await this.stacks.requeueAll(swarm.id);
    await this.networks.saveUse({ ...this.ports.use(swarm), memberIds: [] });
  }

  private async backToPlanned(swarm: ContainerSwarmEntity): Promise<void> {
    if (swarm.state !== 'planned' || swarm.error) await this.swarms.patch(swarm.id, { state: 'planned', error: null });

    await this.networks.saveUse({ ...this.ports.use(swarm), memberIds: [] });
  }
}
