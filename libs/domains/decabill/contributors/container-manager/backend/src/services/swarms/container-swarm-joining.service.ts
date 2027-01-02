import type { InterconnectMemberInfo } from '@decabill/interconnect-api';
import { Injectable } from '@nestjs/common';

import type { SwarmNodeReason } from '../../constants/container-swarm.constants';
import { DEBOUNCE_MS, JOIN_TIMEOUT_MS } from '../../constants/swarm-timing.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import type { JoinCandidate, Manager, NextRun, SwarmServer } from '../../types/swarms.types';
import { message } from '../../utils/errors.utils';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { dockerReasonOf, lastLineOf, serverNameOf, without } from '../../utils/swarms/swarm-nodes.utils';
import { isOwnSwarm, probeProblem } from '../../utils/swarms/swarm-probe.utils';
import { swarmJoinScript, swarmTokenScript } from '../../utils/swarms/swarm-setup-scripts.utils';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmLeavingService } from './container-swarm-leaving.service';
import { ContainerSwarmNetworksService } from './container-swarm-networks.service';
import { ContainerSwarmNodeStateService } from './container-swarm-node-state.service';
import { ContainerSwarmPortsService } from './container-swarm-ports.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

/** How often is looked whether the servers run the traffic policy that opens the ports of the swarm. */
const POLICY_POLL_MS = 10_000;
/** Looks per server (5 minutes); one that still does not have the policy then is looked at with every job only. */
const MAX_POLICY_POLLS = 30;
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Brings servers into a swarm. */
@Injectable()
export class ContainerSwarmJoiningService {
  /** By swarm: how often was looked for every server that still waits for the policy. */
  private readonly policyPolls = new Map<string, Map<string, number>>();

  constructor(
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly networks: ContainerSwarmNetworksService,
    private readonly events: ContainerSwarmEventsService,
    private readonly nodeState: ContainerSwarmNodeStateService,
    private readonly ports: ContainerSwarmPortsService,
    private readonly leaving: ContainerSwarmLeavingService,
  ) {}

  /** Joins the nodes that are ready. `hold`: wait with the stacks until more servers are in. */
  async joinNodes(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    manager: Manager,
  ): Promise<{ next: NextRun; hold: boolean }> {
    const outside = nodes.filter((node) => !node.dockerNodeId && node.state !== 'leaving');

    if (outside.length === 0) {
      await this.ports.closePorts(swarm, nodes);

      return { next: null, hold: false };
    }

    const waiting = await this.waitForServers(swarm, outside, servers);
    const candidates = await this.probeAll(swarm, waiting, swarm.addressPool);

    if (candidates.length === 0) {
      await this.ports.closePorts(swarm, nodes);

      return { next: null, hold: false };
    }

    const members = await this.ports.membersOf(swarm);
    const inside = nodes.flatMap((node) => {
      const member = node.dockerNodeId ? members.get(node.itemId) : undefined;

      return member ? [{ member }] : [];
    });

    await this.ports.openPorts(swarm, [...inside, ...candidates]);

    const reachable = await this.withPolicy(candidates);
    const managerMember = members.get(manager.node.itemId);
    // The manager that hands out the swarm has to let the new servers in.
    const managerWaits =
      reachable.length > 0 && !!managerMember && (await this.networks.listAppliedMemberIds([managerMember])).size === 0;

    if (reachable.length === 0 || managerWaits) {
      for (const { node } of reachable)
        await this.nodeState.change(node, { state: 'waiting', reason: 'policy_pending' });

      // A server that never takes the policy over must not hold up a swarm that runs.
      const waiting = [...without(candidates, reachable), ...(managerWaits ? [manager] : [])];

      return { next: this.nextPolicyPoll(swarm.id, waiting), hold: inside.length < 2 };
    }

    let joined = 0;

    for (const candidate of reachable) {
      const { node, server, member } = candidate;
      const before = node.reason;

      // Taken out again while the others joined.
      if ((await this.nodes.findByIdAndSwarmId(node.id, swarm.id))?.state === 'leaving') continue;

      await this.nodeState.change(node, { state: 'joining', reason: null, error: null, address: member.address });

      const token = await runOnServer(this.servers, manager.server, swarmTokenScript(node.role), { sensitive: true });
      const result =
        token.code === 0 && lastLineOf(token)
          ? await runOnServer(
              this.servers,
              server,
              swarmJoinScript({
                swarmId: swarm.id,
                address: member.address,
                managerAddress: manager.node.address ?? members.get(manager.node.itemId)?.address ?? '',
                mtu: swarm.mtu ?? 0,
              }),
              { input: `${lastLineOf(token)}\n`, sensitive: true, timeoutMs: JOIN_TIMEOUT_MS },
            )
          : { ...token, stdout: '' };
      const dockerNodeId = lastLineOf(result);

      if (result.code !== 0 || !dockerNodeId) {
        // Never the output of the token command.
        const error = token.code === 0 ? dockerReasonOf(result) : 'The manager gave out no join token';

        await this.nodeState.failNode(swarm, candidate, 'join_failed', error, before);
        continue;
      }

      await this.nodeState.markJoined(candidate, dockerNodeId);
      await this.events.happened(swarm, 'node.joined', { node: serverNameOf(server), role: node.role });
      joined += 1;
    }

    if (joined > 0) return { next: DEBOUNCE_MS * 4, hold: true };

    if (reachable.length < candidates.length) {
      return { next: this.nextPolicyPoll(swarm.id, without(candidates, reachable)), hold: false };
    }

    this.policyPolls.delete(swarm.id);

    return { next: null, hold: false };
  }

  /**
   * Soon while one of the waiting servers is new to this, otherwise with the next job. The numbers stay until a server
   * has the policy, so one that never gets it is not asked every few seconds again and again.
   */
  nextPolicyPoll(swarmId: string, waiting: ReadonlyArray<Pick<Manager, 'node'>>): NextRun {
    const before = this.policyPolls.get(swarmId);
    const polls = new Map(waiting.map(({ node }) => [node.id, (before?.get(node.id) ?? 0) + 1]));

    this.policyPolls.set(swarmId, polls);

    return [...polls.values()].some((count) => count <= MAX_POLICY_POLLS) ? POLICY_POLL_MS : null;
  }

  /** Candidates whose servers run the policy that opens the ports of the swarm; the others show what they wait for. */
  async withPolicy(candidates: JoinCandidate[]): Promise<JoinCandidate[]> {
    const applied = await this.networks.listAppliedMemberIds(candidates.map((candidate) => candidate.member));

    for (const { node, member } of candidates) {
      if (!applied.has(member.memberId)) {
        await this.nodeState.change(node, { state: 'waiting', reason: 'policy_pending', error: null });
      } else if (node.reason === 'policy_pending') {
        await this.nodeState.change(node, { state: 'planned', reason: null, error: null });
      }
    }

    return candidates.filter((candidate) => applied.has(candidate.member.memberId));
  }

  /** Nodes whose servers have everything they need; the others show what they wait for. */
  async waitForServers(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    addMembers = true,
  ): Promise<Array<Manager & { member: InterconnectMemberInfo }>> {
    const members = await this.ports.membersOf(swarm);
    const ready: Array<Manager & { member: InterconnectMemberInfo }> = [];
    let canAdd: boolean | null = null;

    for (const node of nodes) {
      const server = servers.get(node.itemId);
      const member = members.get(node.itemId);
      let reason: SwarmNodeReason | null = server ? (server.missing[0] ?? null) : 'provisioning';
      let error: string | null = null;

      if (server && !reason && !member) {
        reason = 'not_member';
        canAdd ??= await this.networks.canAddMembers(swarm.userId);

        // Joins the network on its own as soon as the swarm can start.
        if (canAdd && !addMembers) reason = 'waiting_for_nodes';
        else if (canAdd) {
          try {
            await this.networks.ensureMember(
              swarm.networkId,
              { subscriptionId: node.subscriptionId, itemId: node.itemId },
              { userId: swarm.userId },
            );
            reason = 'member_pending';
          } catch (cause: unknown) {
            error = message(cause);
          }
        }
      } else if (!reason && member?.status !== 'active') {
        reason = 'member_pending';
      }

      if (reason || !server || !member) {
        await this.nodeState.change(node, { state: 'waiting', reason, error });
        continue;
      }

      // Nothing missing any more, but the swarm may have to wait for others (the policy is checked later).
      if (node.state === 'waiting' && node.reason !== 'policy_pending')
        await this.nodeState.change(node, { state: 'planned', reason: null, error: null });

      ready.push({ node, server, member });
    }

    return ready;
  }

  /** Looks at the hosts; only those that can join are returned. */
  async probeAll(
    swarm: ContainerSwarmEntity,
    entries: Array<Manager & { member: InterconnectMemberInfo }>,
    pool: string | null,
  ): Promise<JoinCandidate[]> {
    const results = await Promise.all(
      entries.map(async (entry): Promise<JoinCandidate | null> => {
        let probe = await this.servers.probe(entry.server);

        // Left over from a swarm it was removed from while it did not answer (or an interrupted join).
        if (
          probe &&
          probe !== 'docker_missing' &&
          probe.marker &&
          UUID_PATTERN.test(probe.marker) &&
          isOwnSwarm(probe)
        ) {
          await this.leaving.leaveHost(probe.marker, entry.server);
          probe = await this.servers.probe(entry.server);
        }

        if (!probe || probe === 'docker_missing') {
          await this.nodeState.change(entry.node, {
            state: 'waiting',
            reason: probe ? 'docker_missing' : 'server_unreachable',
            error: null,
          });

          return null;
        }

        const problem = probeProblem(probe, pool);

        if (problem) {
          await this.nodeState.failNode(swarm, entry, problem.reason, problem.error ?? null);

          return null;
        }

        return { ...entry, probe };
      }),
    );

    return results.filter((entry): entry is JoinCandidate => !!entry);
  }

  /** The next look at the ports of the swarm is a first one again. */
  forget(swarmId: string): void {
    this.policyPolls.delete(swarmId);
  }
}
