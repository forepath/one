import { randomUUID } from 'node:crypto';

import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';

import {
  InterconnectModuleApi,
  type InterconnectMemberInfo,
} from '../../interconnect/services/interconnect-module-api.service';
import { CONTAINER_MANAGER_MODULE_KEY } from '../constants/container-manager.constants';
import {
  isFormerManager,
  SWARM_JOINED_STATES,
  SWARM_NOTICE_MAJORITY,
  SWARM_NOTICE_NODE,
  SWARM_NOTICE_STACK,
  SWARM_NOTICE_STARTED,
  SWARM_NOTICE_UNREACHABLE,
  SWARM_OVERLAY_OVERHEAD,
  SWARM_PORTS,
  type SwarmNodeReason,
} from '../constants/container-swarm.constants';
import type { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';
import type { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';
import type { ContainerSwarmEntity } from '../entities/container-swarm.entity';
import { ContainerSwarmChangesRepository } from '../repositories/container-swarm-changes.repository';
import { ContainerSwarmNodesRepository } from '../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../repositories/container-swarm-stacks.repository';
import { ContainerSwarmsRepository } from '../repositories/container-swarms.repository';
import { inBackground, inParallel, JobRuns, onRequest, withinTime } from '../utils/background-work.utils';
import { ownedStackDeployScript } from '../utils/container-swarm-owned.utils';
import {
  SWARM_DEMOTED_SCRIPT,
  SWARM_ROTATE_TOKENS_SCRIPT,
  SWARM_STACK_STOPPING_EXIT_CODE,
  SWARM_STACK_FOREIGN_EXIT_CODE,
  SWARM_STACK_WAITING_EXIT_CODE,
  SWARM_START_FORGOTTEN_SCRIPT,
  SWARM_STATE_SCRIPT,
  SWARM_STILL_MANAGER_EXIT_CODE,
  SWARM_TAKEN_BACK_EXIT_CODE,
  swarmDemoteScript,
  swarmFormerManagerScript,
  swarmInitScript,
  swarmJoinScript,
  swarmLeaveScript,
  swarmNetworksScript,
  swarmNodeRemoveScript,
  swarmNodeUpdateScript,
  swarmReadyNodesScript,
  swarmStackDeployScript,
  swarmStackNameScript,
  swarmStackRemoveScript,
  swarmTokenScript,
} from '../utils/container-swarm-scripts.utils';
import {
  chooseAddressPool,
  isOwnSwarm,
  keepsMajority,
  parseSwarmState,
  probeProblem,
  swarmWarnings,
  type SwarmObservation,
  type SwarmProbe,
} from '../utils/container-swarm-state.utils';

import { ComposeUnavailableError } from './container-compose-files.service';
import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmRecoveryService } from './container-swarm-recovery.service';
import {
  ContainerSwarmServersService,
  runOnServer,
  type SwarmServer,
  UNREACHABLE_EXIT_CODE,
} from './container-swarm-servers.service';
import {
  ContainerSwarmStackPreparationService,
  type StackPreparation,
} from './container-swarm-stack-preparation.service';
import type { SwarmPass } from './container-swarm-volume-hosts.service';
import { ContainerSwarmVolumesService, type SwarmVolumesView } from './container-swarm-volumes.service';

/** What may be open for a server when it is no longer part of the swarm. */
const SWARM_NOTICES_OF_NODE = [SWARM_NOTICE_NODE, SWARM_NOTICE_UNREACHABLE, SWARM_NOTICE_MAJORITY, SWARM_NOTICE_STACK];
const DEBOUNCE_MS = 500;
const LEASE_MS = 120_000;
const LEASE_RENEW_MS = 40_000;
const BUSY_RETRY_MS = 10_000;
/** How often is looked whether the servers run the traffic policy that opens the ports of the swarm. */
const POLICY_POLL_MS = 10_000;
/** Looks per server (5 minutes); one that still does not have the policy then is looked at with every job only. */
const MAX_POLICY_POLLS = 30;
/** How long the job waits for a swarm before it goes on with the next. */
const JOB_SWARM_TIMEOUT_MS = 60_000;
/** Docker takes a few seconds for a change of a role. */
const DEMOTION_POLL_MS = 2_000;
const DRAIN_POLL_MS = 5_000;
const DRAIN_TIMEOUT_MS = 120_000;
const JOIN_TIMEOUT_MS = 120_000;
const DEPLOY_TIMEOUT_MS = 5 * 60_000;
/** Containers that still stop are looked at this often, for this long; then it is reported (and still waited for). */
const STOPPING_POLL_MS = 5_000;
const STOPPING_LIMIT_MS = 5 * 60_000;
/** A server with local data that is down: how often is looked whether it is back, first and after a while. */
const RETURN_POLL_MS = 5_000;
const RETURN_SLOW_POLL_MS = 20_000;
const RETURN_SLOW_AFTER_MS = 10 * 60_000;
/** Every pass starts the looks again, so they end by themselves. */
const MAX_RETURN_POLLS = 15;
/** Former managers of a recovered swarm are looked for this often, for half an hour; then with every job. */
const REJOIN_POLL_MS = 10_000;
const MAX_REJOIN_POLLS = 180;
/** Docker takes up to half a minute to give a new manager its vote; looked for this often, for five minutes. */
const VOTE_POLL_MS = 5_000;
/** After a loss of the majority, Docker shows servers as down until each has reached the new leader. */
const SETTLE_MS = 2 * 60_000;
const MAX_VOTE_POLLS = 60;
/** Looks a former manager that answers gets to come back by itself; Docker takes about 15 seconds. */
const REJOIN_GRACE_POLLS = 3;
/** Whole budget of a server leaving because its service ends. */
/** A request waits up to 15 seconds for the pass that runs. */
const EXCLUSIVE_ATTEMPTS = 15;
const EXCLUSIVE_RETRY_MS = 1_000;
const TEARDOWN_TIMEOUT_MS = 4 * 60_000;
const CHANGE_RETENTION_MS = 365 * 86_400_000;
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Milliseconds until the swarm needs another look; null: with the next job. */
type NextRun = number | null;

interface Manager {
  node: ContainerSwarmNodeEntity;
  server: SwarmServer;
}

interface JoinCandidate extends Manager {
  member: InterconnectMemberInfo;
  probe: SwarmProbe;
}

/**
 * Brings swarms to what the customer defined: waits for the servers, creates the swarm, joins and removes nodes,
 * applies roles and availability and deploys stacks. Works in short steps whose progress is in the database, so it
 * goes on after a restart; one process works on a swarm at a time (lease). Triggered by changes and by a job.
 */
@Injectable()
export class ContainerSwarmReconcilerService implements OnModuleDestroy {
  private readonly logger = new Logger(ContainerSwarmReconcilerService.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly jobs = new JobRuns();
  /** By swarm: how often was looked for every server that still waits for the policy. */
  private readonly policyPolls = new Map<string, Map<string, number>>();

  /** By swarm: looks for the votes of new managers. */
  private readonly votePolls = new Map<string, number>();
  /** Swarms that can be managed again, and until when Docker may still take running servers for down. */
  private readonly settling = new Map<string, number>();
  /** By swarm: looks for former managers after it was recovered. */
  private readonly rejoinPolls = new Map<string, number>();
  /** By node: looks at which a former manager answered. */
  private readonly rejoinAnswers = new Map<string, number>();

  /** By swarm: servers whose return is waited for, and the next look. */
  private readonly returning = new Map<string, { nodeIds: string; since: number; timer: NodeJS.Timeout }>();

  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly changes: ContainerSwarmChangesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly interconnect: InterconnectModuleApi,
    private readonly events: ContainerSwarmEventsService,
    private readonly volumes: ContainerSwarmVolumesService,
    private readonly preparation: ContainerSwarmStackPreparationService,
    private readonly recovery: ContainerSwarmRecoveryService,
  ) {}

  onModuleDestroy(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);

    for (const { timer } of this.returning.values()) clearTimeout(timer);

    this.timers.clear();
    this.returning.clear();
  }

  /** Works on the swarm soon, in the background. */
  trigger(swarmId: string, delayMs = DEBOUNCE_MS): void {
    const tenantId = getTenantIdOrDefault();
    const key = `${tenantId}:${swarmId}`;
    const pending = this.timers.get(key);

    if (pending) clearTimeout(pending);

    const timer = setTimeout(() => {
      this.timers.delete(key);
      // Also when the job has started it: there is something to do.
      void onRequest(() => runWithTenantId(tenantId, () => this.reconcile(swarmId)));
    }, delayMs);

    timer.unref?.();
    this.timers.set(key, timer);
  }

  /**
   * Job: every swarm of the tenant, the longest unchecked first, a few at a time. A swarm whose servers do not answer
   * is not waited for longer than {@link JOB_SWARM_TIMEOUT_MS}: its pass ends on its own (it has the lease).
   */
  async reconcileTenant(): Promise<void> {
    await this.jobs.run(getTenantIdOrDefault(), async () => {
      await inBackground(
        async () =>
          await inParallel(
            await this.swarms.findAllIds(),
            (id) => id,
            async (id) => void (await withinTime(this.reconcile(id), JOB_SWARM_TIMEOUT_MS)),
          ),
      );
      await this.changes.deleteOlderThan(new Date(Date.now() - CHANGE_RETENTION_MS));
    });
  }

  /** One pass over a swarm; schedules the next one when work is left. Never throws. */
  async reconcile(swarmId: string): Promise<void> {
    try {
      const next = await this.withLease(swarmId, () => this.pass(swarmId));

      if (next === 'busy') this.trigger(swarmId, BUSY_RETRY_MS);
      else if (next !== null) this.trigger(swarmId, next);
    } catch (error: unknown) {
      this.logger.warn(`Swarm ${swarmId} could not be brought up to date: ${message(error)}`);
    }
  }

  /** Work that must not happen during a pass; null: the current pass takes too long. */
  async exclusively<T>(swarmId: string, work: () => Promise<T>, attempts = EXCLUSIVE_ATTEMPTS): Promise<T | null> {
    for (let left = attempts; left > 0; left--) {
      const result = await this.withLease(swarmId, work);

      if (result !== 'busy') return result;

      await new Promise((resolve) => setTimeout(resolve, EXCLUSIVE_RETRY_MS));
    }

    return null;
  }

  private async withLease<T>(swarmId: string, work: () => Promise<T>): Promise<T | 'busy'> {
    const token = randomUUID();

    if (!(await this.swarms.lease(swarmId, token, LEASE_MS))) {
      return (await this.swarms.findById(swarmId)) ? 'busy' : (null as T);
    }

    const tenantId = getTenantIdOrDefault();
    const renew = setInterval(() => {
      void runWithTenantId(tenantId, () => this.swarms.lease(swarmId, token, LEASE_MS)).catch(() => undefined);
    }, LEASE_RENEW_MS);

    renew.unref?.();

    try {
      return await work();
    } finally {
      clearInterval(renew);
      await this.swarms.release(swarmId, token);
    }
  }

  private async pass(swarmId: string): Promise<NextRun> {
    const swarm = await this.swarms.findById(swarmId);

    if (!swarm) {
      this.policyPolls.delete(swarmId);
      this.rejoinPolls.delete(swarmId);
      this.votePolls.delete(swarmId);
      this.settling.delete(swarmId);

      return null;
    }

    await this.swarms.patch(swarmId, { lastCheckedAt: new Date() });

    const nodes = await this.nodes.findBySwarmIds([swarmId]);

    if (swarm.state === 'dissolving') return await this.dissolve(swarm, nodes);

    const servers = await this.servers.findAll(nodes);

    if (swarm.state === 'recovering') return await this.recovery.proceed(swarm, nodes, servers);

    return swarm.clusterId ? await this.maintain(swarm, nodes, servers) : await this.start(swarm, nodes, servers);
  }

  // ---- start ----

  /** Planned swarm: created once two assigned servers are ready and one of them is a manager. */
  private async start(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<NextRun> {
    await this.dropUnjoined(swarm, nodes, servers);

    const staying = nodes.filter((node) => node.state !== 'leaving');
    const enough = (entries: ReadonlyArray<Pick<Manager, 'node'>>) =>
      entries.length >= 2 && entries.some((entry) => entry.node.role === 'manager');
    // Nothing on the servers changes (not even the network) before the swarm can really start.
    const equipped = staying.filter((node) => servers.get(node.itemId)?.missing.length === 0);
    const waiting = await this.waitForServers(swarm, staying, servers, enough(equipped.map((node) => ({ node }))));

    if (!enough(waiting)) {
      await this.backToPlanned(swarm);

      return null;
    }

    const candidates = await this.probeAll(swarm, waiting, null);

    if (!enough(candidates)) {
      await this.backToPlanned(swarm);

      return null;
    }

    const mtu = (await this.interconnect.effectiveMtu(swarm.networkId)) - SWARM_OVERLAY_OVERHEAD;
    const pool = chooseAddressPool([
      ...(await this.interconnect.reservedCidrs(swarm.networkId)),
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

    await this.openPorts(swarm, candidates);

    const reachable = await this.withPolicy(candidates);

    // The others join once their servers have the policy too.
    if (!enough(reachable)) return this.nextPolicyPoll(swarm.id, without(candidates, reachable));

    this.policyPolls.delete(swarm.id);

    const first = reachable.find((candidate) => candidate.node.role === 'manager') as JoinCandidate;
    const before = first.node.reason;

    await this.change(first.node, { state: 'joining', reason: null, error: null, address: first.member.address });

    const result = await this.exec(
      first.server,
      swarmInitScript({ swarmId: swarm.id, address: first.member.address, pool, mtu }),
      { timeoutMs: JOIN_TIMEOUT_MS },
    );
    const [clusterId, dockerNodeId] = lastLine(result).split(' ');

    if (result.code !== 0 || !clusterId || !dockerNodeId) {
      await this.failNode(swarm, first, 'join_failed', reasonOf(result), before);
      await this.swarms.patch(swarm.id, { state: 'planned', error: reasonOf(result) });

      return null;
    }

    await this.swarms.patch(swarm.id, { clusterId, addressPool: pool, mtu, startedAt: new Date(), error: null });
    await this.markJoined(first, dockerNodeId);
    await this.events.happened(swarm, 'swarm.start', { node: label(first.server), addressPool: pool });
    this.events.notify(
      target(first.node),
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

  private async backToPlanned(swarm: ContainerSwarmEntity): Promise<void> {
    if (swarm.state !== 'planned' || swarm.error) await this.swarms.patch(swarm.id, { state: 'planned', error: null });

    await this.interconnect.setUse({ ...this.use(swarm), memberIds: [] });
  }

  // ---- running swarm ----

  private async maintain(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<NextRun> {
    const found = await this.findManager(nodes, servers);

    if (!found) return await this.withoutManager(swarm, nodes, servers);

    const { manager, observation } = found;
    let next: NextRun = null;
    const soon = (delay: NextRun) => {
      if (delay !== null) next = next === null ? delay : Math.min(next, delay);
    };

    // Reported for one server, while another one may answer now.
    this.resolveFor(nodes, SWARM_NOTICE_UNREACHABLE);

    if (!swarm.networksReady && swarm.mtu) {
      const result = await this.exec(manager.server, swarmNetworksScript(swarm.mtu), { timeoutMs: JOIN_TIMEOUT_MS });

      if (result.code !== 0) {
        await this.swarms.patch(swarm.id, { error: reasonOf(result) });

        return null;
      }

      await this.swarms.patch(swarm.id, { networksReady: true, error: null });
    }

    if (swarm.state === 'unreachable') this.settling.set(swarm.id, Date.now() + SETTLE_MS);

    const unsure = await this.syncNodes(swarm, nodes, servers, observation);

    if (unsure) soon(REJOIN_POLL_MS);

    soon(await this.bringBack(swarm, nodes, servers, manager, observation));
    soon(await this.applyRoles(swarm, nodes, servers, manager, observation));

    for (const node of nodes.filter((entry) => entry.state === 'leaving')) {
      const outcome = await this.removeNode(swarm, node, nodes, servers.get(node.itemId) ?? null, manager, observation);

      if (outcome === 'draining') soon(DRAIN_POLL_MS);
      else if (outcome === 'removed') soon(DEBOUNCE_MS);
    }

    const joining = await this.joinNodes(swarm, nodes, servers, manager);

    soon(joining.next);

    if ((await this.swarms.findById(swarm.id))?.rotateTokens) {
      const result = await this.exec(manager.server, SWARM_ROTATE_TOKENS_SCRIPT, { sensitive: true });

      if (result.code === 0) await this.swarms.patch(swarm.id, { rotateTokens: false });
    }

    const pass: SwarmPass = { swarm, nodes, servers, manager, observation };
    const { view, next: followUp } = await this.volumes.sync(pass);

    soon(followUp);

    this.watchReturn(pass, view);

    // The first containers are spread over all nodes that are ready to join.
    if (!joining.hold && (await this.deployStacks(pass, view))) soon(STOPPING_POLL_MS);

    if (observation.forgotten.length > 0) await this.exec(manager.server, SWARM_START_FORGOTTEN_SCRIPT);

    await this.updateState(swarm, servers, observation, unsure);

    return next;
  }

  /** A manager that answers with a majority behind it; one that stays is preferred. */
  private async findManager(
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    except?: string,
  ): Promise<{ manager: Manager; observation: SwarmObservation } | null> {
    for (const { node, server } of managersOf(nodes, servers)) {
      if (node.id === except) continue;

      const result = await this.exec(server, SWARM_STATE_SCRIPT);

      if (result.code === 0 && result.stdout?.includes('@@nodes')) {
        return { manager: { node, server }, observation: parseSwarmState(result.stdout) };
      }
    }

    return null;
  }

  /** Runs a script on the first manager that answers; null: none does. */
  async onManager(
    swarmId: string,
    script: string,
    options: Parameters<ContainerSwarmServersService['run']>[2] = {},
  ): Promise<Pick<NodeExecResult, 'code' | 'stdout' | 'stderr'> | null> {
    const nodes = await this.nodes.findBySwarmIds([swarmId]);
    const servers = await this.servers.findAll(nodes);

    for (const { server } of managersOf(nodes, servers)) {
      const result = await this.exec(server, script, options);

      if (result.code !== UNREACHABLE_EXIT_CODE) return result;
    }

    return null;
  }

  private async withoutManager(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<NextRun> {
    const joined = nodes.filter((node) => node.dockerNodeId);

    // Every server of the swarm is gone: the definition stays and starts anew.
    if (joined.length === 0) {
      await this.dropUnjoined(swarm, nodes, servers);
      await this.resetToPlanned(swarm);

      return DEBOUNCE_MS;
    }

    await this.dropUnjoined(swarm, nodes, servers);

    // Docker may count other managers than Decabill does, so the servers themselves say what is the case.
    const lost = await this.recordHosts(swarm, joined, servers);

    if (swarm.state !== 'unreachable') {
      await this.events.happened(
        swarm,
        'swarm.unreachable',
        { cause: lost ? 'majority_lost' : 'no_manager' },
        lost ? 'The managers have no majority' : 'No manager answers',
      );

      const [first] = joined.filter((node) => node.role === 'manager');

      if (first) {
        this.events.notify(
          target(first),
          SWARM_NOTICE_UNREACHABLE,
          'danger',
          { swarmId: swarm.id, swarm: swarm.name, cause: lost ? 'majority_lost' : 'no_manager' },
          lost
            ? {
                en: `The swarm ${swarm.name} cannot be managed: its managers have lost their majority. What runs keeps running. Start the missing managers. If they are lost for good, choose "Recover swarm" on the page of the swarm.`,
                de: `Der Swarm ${swarm.name} kann nicht verwaltet werden: Seine Manager haben ihre Mehrheit verloren. Was läuft, läuft weiter. Starten Sie die fehlenden Manager. Sind sie endgültig verloren, wählen Sie auf der Seite des Swarms „Swarm wiederherstellen“.`,
              }
            : {
                en: `The swarm ${swarm.name} cannot be managed: no manager answers. Start the managers. If only some of them come back, choose "Recover swarm" on the page of the swarm.`,
                de: `Der Swarm ${swarm.name} kann nicht verwaltet werden: Kein Manager antwortet. Starten Sie die Manager. Kommen nur einzelne zurück, wählen Sie auf der Seite des Swarms „Swarm wiederherstellen“.`,
              },
        );
      }
    }

    await this.swarms.patch(swarm.id, { state: 'unreachable', lastCheckedAt: new Date() });

    return null;
  }

  /** Writes what the servers say while no manager can speak for them. True: managers answer, but have no majority. */
  private async recordHosts(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<boolean> {
    let lost = false;

    for (const { node, status } of await this.recovery.look(swarm, nodes, servers)) {
      if (node.state === 'leaving') {
        lost ||= !!status?.own && status.isManager;
      } else if (isFormerManager(node)) {
        // Whatever it says: it does not count before the recovered swarm has taken it back.
        lost ||= !!status?.own && status.isManager;
        await this.change(node, { state: 'unreachable', leader: false });
      } else if (!status) {
        await this.change(node, { state: 'unreachable', reason: 'server_unreachable', leader: false });
      } else if (status.own && status.isManager) {
        lost = true;
        await this.change(node, {
          state: 'ready',
          reason: 'no_majority',
          error: null,
          actualRole: 'manager',
          leader: false,
        });
      } else if (status.own) {
        await this.change(node, { state: 'ready', reason: null, error: null, leader: false });
      }
    }

    return lost;
  }

  private async resetToPlanned(swarm: ContainerSwarmEntity): Promise<void> {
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

    for (const stack of await this.stacks.findBySwarmId(swarm.id)) {
      if (stack.state === 'removing') await this.stacks.delete(stack.id);
    }

    await this.stacks.requeueAll(swarm.id);
    await this.interconnect.setUse({ ...this.use(swarm), memberIds: [] });
  }

  /** Writes what the manager reports; the in-memory nodes follow. True: a server has to be looked at again soon. */
  private async syncNodes(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    observation: SwarmObservation,
  ): Promise<boolean> {
    const settling = Date.now() < (this.settling.get(swarm.id) ?? 0);
    let unsure = false;
    const observed = new Map(observation.nodes.map((node) => [node.dockerNodeId, node]));

    for (const node of nodes) {
      if (!node.dockerNodeId) continue;

      const seen = observed.get(node.dockerNodeId);

      // Former managers of a recovered swarm count again once Docker has given them a vote.
      if (seen && isFormerManager(node) && !(seen.ready && seen.voter)) continue;

      if (!seen) {
        // Removed by somebody on the server: joined again (a leaving node is finished by removeNode).
        if (node.state !== 'leaving') {
          await this.change(node, {
            dockerNodeId: null,
            actualRole: null,
            leader: false,
            taskCount: 0,
            state: 'waiting',
            reason: null,
          });
        }

        continue;
      }

      const state = node.state === 'leaving' ? 'leaving' : seen.ready ? 'ready' : 'unreachable';
      const reason: SwarmNodeReason | null = seen.ready
        ? node.reason === 'change_failed'
          ? node.reason
          : null
        : servers.get(node.itemId)?.missing.includes('suspended')
          ? 'suspended'
          : 'node_down';

      // It answered during the whole outage: no alarm before it had the time to reach the new leader.
      if (settling && state === 'unreachable' && node.state === 'ready') {
        unsure = true;
        continue;
      }

      if (state === 'unreachable' && node.state === 'ready') {
        await this.events.happened(swarm, 'node.unreachable', { node: seen.hostname }, 'The node does not answer');
        this.notifyNode(swarm, node, seen.hostname);
      } else if (state === 'ready' && node.state === 'unreachable') {
        this.servers.isBack(node.itemId);
        await this.events.happened(swarm, 'node.ready', { node: seen.hostname });
        this.events.resolve(target(node), SWARM_NOTICE_NODE);
      }

      await this.change(node, {
        // A manager until it is certain that it has stopped being one, and not before it has a vote.
        actualRole: seen.voter || node.actualRole === 'manager' ? 'manager' : 'worker',
        leader: seen.leader,
        taskCount: seen.tasks,
        ...(JSON.stringify(node.facts) === JSON.stringify(seen.facts) ? {} : { facts: seen.facts }),
        ...(state === 'leaving' ? {} : { state, reason, ...(reason ? {} : { error: null }) }),
      });
    }

    return unsure;
  }

  /**
   * Applies wanted roles (promotions first) and availability. Milliseconds until the next look, null: nothing changed.
   * One manager is demoted at a time, and only while the others keep their majority without it.
   */
  private async applyRoles(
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
        if (node.reason === 'change_failed') await this.change(node, { reason: null, error: null });

        continue;
      }

      if (promote || availability) {
        const result = await this.exec(
          manager.server,
          swarmNodeUpdateScript(seen.dockerNodeId, {
            ...(promote ? { role: 'manager' } : {}),
            ...(availability ? { availability } : {}),
          }),
        );

        if (result.code !== 0) {
          await this.change(node, { reason: 'change_failed', error: reasonOf(result) });
          continue;
        }

        next = DEMOTION_POLL_MS;
        await this.change(node, { reason: null, error: null });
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
        else await this.change(node, { reason: 'change_failed', error: problem });

        continue;
      }

      const server = servers.get(node.itemId) ?? null;
      const outcome = await this.demote(manager, server, seen.dockerNodeId, started);

      if (outcome === 'done') {
        await this.change(node, { actualRole: 'worker', leader: false, reason: null, error: null });
        await this.events.happened(swarm, 'node.changed', { node: seen.hostname, role: 'worker' });
      } else if (outcome === 'unreachable') {
        await this.change(node, {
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
  private async demote(
    manager: Manager,
    server: SwarmServer | null,
    dockerNodeId: string,
    started: boolean,
  ): Promise<'done' | 'pending' | 'unreachable'> {
    // Not even started while the server does not answer.
    if (!started && (!server || (await this.exec(server, 'docker info >/dev/null 2>&1')).code !== 0)) {
      return 'unreachable';
    }

    if ((await this.exec(manager.server, swarmDemoteScript(dockerNodeId))).code !== 0) return 'pending';

    const stopped = server ? (await this.exec(server, SWARM_DEMOTED_SCRIPT)).code : UNREACHABLE_EXIT_CODE;

    if (stopped === 0) return 'done';

    if (stopped === SWARM_STILL_MANAGER_EXIT_CODE) return 'pending';

    await this.exec(manager.server, swarmNodeUpdateScript(dockerNodeId, { role: 'manager' }));

    return 'unreachable';
  }

  /**
   * Managers from before the swarm was recovered. Docker makes them give up what they knew once they reach the swarm.
   * One that has not after a while (two of three may even go on as a swarm of their own) leaves and joins again.
   */
  private async bringBack(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    manager: Manager,
    observation: SwarmObservation,
  ): Promise<NextRun> {
    const former = nodes.filter((node) => isFormerManager(node) && node.state !== 'leaving');

    await Promise.all(
      former.map(async (node) => {
        const server = servers.get(node.itemId) ?? null;

        if (!node.dockerNodeId || !server || server.missing.includes('suspended')) return;

        const answers = this.rejoinAnswers.get(node.id) ?? 0;
        const leave = answers >= REJOIN_GRACE_POLLS;
        const result = await this.exec(
          server,
          swarmFormerManagerScript(swarm.id, manager.node.dockerNodeId as string, leave),
          { timeoutMs: JOIN_TIMEOUT_MS },
        );
        const seen = observation.nodes.find((entry) => entry.dockerNodeId === node.dockerNodeId);

        if (result.code === SWARM_TAKEN_BACK_EXIT_CODE && seen?.ready) {
          await this.change(node, {
            state: 'ready',
            reason: null,
            error: null,
            actualRole: seen.voter ? 'manager' : 'worker',
          });
        }

        if (result.code !== 0) return;

        if (!leave) {
          this.rejoinAnswers.set(node.id, answers + 1);

          return;
        }

        // Removed only after it left: refused by the swarm, it would never notice that it is no manager any more.
        if ((await this.exec(manager.server, swarmNodeRemoveScript(node.dockerNodeId))).code !== 0) return;

        await this.change(node, {
          dockerNodeId: null,
          actualRole: null,
          leader: false,
          taskCount: 0,
          state: 'waiting',
          reason: null,
          error: null,
        });
        this.servers.isBack(node.itemId);
        await this.events.happened(swarm, 'node.rejoins', { node: seen?.hostname || label(server) });
      }),
    );

    for (const node of nodes) if (!isFormerManager(node)) this.rejoinAnswers.delete(node.id);

    if (former.every((node) => !isFormerManager(node))) {
      this.rejoinPolls.delete(swarm.id);

      return null;
    }

    const polls = (this.rejoinPolls.get(swarm.id) ?? 0) + 1;

    this.rejoinPolls.set(swarm.id, polls);

    return polls <= MAX_REJOIN_POLLS ? REJOIN_POLL_MS : null;
  }

  // ---- leaving ----

  /** Nodes that shall leave but never got into the swarm (at most a join was interrupted). */
  private async dropUnjoined(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<void> {
    for (const node of nodes.filter((entry) => entry.state === 'leaving' && !entry.dockerNodeId)) {
      if (node.address) await this.leaveHost(swarm.id, servers.get(node.itemId) ?? null);

      await this.nodes.delete(node.id);
      this.resolveFor([node], ...SWARM_NOTICES_OF_NODE);
    }
  }

  private async removeNode(
    swarm: ContainerSwarmEntity,
    node: ContainerSwarmNodeEntity,
    nodes: ContainerSwarmNodeEntity[],
    server: SwarmServer | null,
    manager: Manager,
    observation: SwarmObservation,
  ): Promise<'draining' | 'removed' | 'failed'> {
    const seen = observation.nodes.find((entry) => entry.dockerNodeId === node.dockerNodeId);
    // A manager from before a recovery stays marked as one: it must not speak for the swarm while it is leaving.
    const former = isFormerManager(node);
    const failed: SwarmNodeReason | null = former ? node.reason : 'leave_failed';

    if (seen) {
      const managers = observation.nodes.filter((entry) => entry.voter);

      if (seen.voter && managers.length === 1) {
        await this.change(node, { reason: failed, error: 'The last manager cannot leave' });

        return 'failed';
      }

      if (manager.node.id === node.id) {
        await this.change(node, { reason: failed, error: 'No other manager answers' });

        return 'failed';
      }

      if (seen.availability !== 'drain') {
        await this.exec(manager.server, swarmNodeUpdateScript(seen.dockerNodeId, { availability: 'drain' }));

        if (!node.forceRemove && seen.tasks > 0) return 'draining';
      }

      const since = node.leavingSince?.getTime() ?? 0;

      if (!node.forceRemove && seen.ready && seen.tasks > 0 && Date.now() - since < DRAIN_TIMEOUT_MS) return 'draining';

      // Demoted while it still answers, so the managers keep their majority.
      if (seen.ready && (seen.role === 'manager' || seen.voter || node.actualRole === 'manager')) {
        const started = seen.role === 'worker';
        const problem = started ? null : demotionProblem(node, nodes, manager, observation);

        if (problem) {
          await this.change(node, { reason: failed, error: problem });

          return 'failed';
        }

        const outcome = await this.demote(manager, server, seen.dockerNodeId, started);

        // Forced: it is shut out of the swarm below, whatever it believes to be.
        if (outcome !== 'done' && !node.forceRemove) {
          await this.change(
            node,
            outcome === 'pending'
              ? { reason: former ? node.reason : null, error: null }
              : { reason: failed, error: 'The server could not be reached' },
          );

          return outcome === 'pending' ? 'draining' : 'failed';
        }

        if (outcome === 'done') await this.change(node, { actualRole: 'worker', leader: false });
      }
    }

    const left = await this.leaveHost(swarm.id, server);

    if (!left && !node.forceRemove && server) {
      await this.change(node, { reason: failed, error: 'The server could not be reached' });

      return 'failed';
    }

    if (seen) {
      const result = await this.exec(manager.server, swarmNodeRemoveScript(seen.dockerNodeId));

      if (result.code !== 0) {
        await this.change(node, { reason: failed, error: reasonOf(result) });

        return 'failed';
      }
    }

    await this.nodes.delete(node.id);
    await this.swarms.patch(swarm.id, { rotateTokens: true });
    this.volumes.forgetNode(node);
    this.resolveFor([node], ...SWARM_NOTICES_OF_NODE);
    await this.closePorts(
      swarm,
      nodes.filter((entry) => entry.id !== node.id),
    );
    await this.events.happened(swarm, 'node.left', { node: seen?.hostname ?? label(server) });

    return 'removed';
  }

  private async leaveHost(swarmId: string, server: SwarmServer | null): Promise<boolean> {
    if (!server) return false;

    return (await this.exec(server, swarmLeaveScript(swarmId), { timeoutMs: JOIN_TIMEOUT_MS })).code === 0;
  }

  /** Every node leaves; the swarm row goes last. */
  private async dissolve(swarm: ContainerSwarmEntity, nodes: ContainerSwarmNodeEntity[]): Promise<NextRun> {
    const servers = await this.servers.findAll(nodes);
    let remaining = 0;

    for (const node of [...nodes].sort((a, b) => Number(a.role === 'manager') - Number(b.role === 'manager'))) {
      const server = servers.get(node.itemId) ?? null;

      if (node.address && server && !(await this.leaveHost(swarm.id, server)) && !swarm.dissolveForce) {
        await this.nodes.patch(node.id, { reason: 'leave_failed', error: 'The server could not be reached' });
        remaining += 1;
        continue;
      }

      await this.nodes.delete(node.id);
      this.volumes.forgetNode(node);
      this.resolveFor([node], ...SWARM_NOTICES_OF_NODE);
    }

    if (remaining > 0) return null;

    await this.interconnect.removeUse(CONTAINER_MANAGER_MODULE_KEY, swarm.id);
    await this.swarms.delete(swarm.id);
    await this.events.dissolved(swarm);

    return null;
  }

  /**
   * The service of a node ends and its server is deleted right after: the node is emptied and removed first. A worker
   * takes over when the last manager goes. Bounded in time; the row is gone afterwards in any case.
   */
  async leaveForTeardown(itemId: string): Promise<void> {
    const [node] = await this.nodes.findByItemIds([itemId]);

    if (!node) return;

    try {
      if (node.dockerNodeId) {
        await this.nodes.patch(node.id, { state: 'leaving', leavingSince: new Date() });
        await this.teardownNode(node.swarmId, node.id);
      }
    } catch (error: unknown) {
      this.logger.warn(`Node ${node.id} could not leave its swarm before its server ended: ${message(error)}`);
    }

    await this.nodes.delete(node.id);

    const swarm = await this.swarms.findById(node.swarmId);

    if (swarm) await this.closePorts(swarm, await this.nodes.findBySwarmIds([swarm.id]));

    this.trigger(node.swarmId);
  }

  private async teardownNode(swarmId: string, nodeId: string): Promise<void> {
    const deadline = Date.now() + TEARDOWN_TIMEOUT_MS;
    let forced = false;

    while (Date.now() < deadline) {
      const outcome = await this.withLease(swarmId, async () => {
        const swarm = await this.swarms.findById(swarmId);
        const nodes = await this.nodes.findBySwarmIds([swarmId]);
        const node = nodes.find((entry) => entry.id === nodeId);

        if (!swarm || !node) return 'removed' as const;

        const servers = await this.servers.findAll(nodes);
        const server = await this.servers.find(node.subscriptionId, node.itemId, { ended: true });
        const others = nodes.filter((entry) => entry.id !== nodeId && entry.dockerNodeId);

        if (others.length === 0) {
          await this.leaveHost(swarmId, server);

          return 'removed' as const;
        }

        const found = await this.findManager(nodes, servers, nodeId);

        if (!found) {
          // Only this node is a manager: a worker takes over.
          const own = await this.findManager([node], new Map(server ? [[node.itemId, server]] : []));
          const heir = own?.observation.nodes.find((entry) => entry.dockerNodeId !== node.dockerNodeId && entry.ready);
          const heirNode = nodes.find((entry) => entry.dockerNodeId && entry.dockerNodeId === heir?.dockerNodeId);

          if (!own || !heir || !heirNode) return 'removed' as const;

          await this.exec(own.manager.server, swarmNodeUpdateScript(heir.dockerNodeId, { role: 'manager' }));
          await this.nodes.patch(heirNode.id, { role: 'manager', actualRole: 'manager' });
          await this.events.happened(swarm, 'node.changed', { node: heir.hostname, role: 'manager' });

          return 'draining' as const;
        }

        return await this.removeNode(swarm, node, nodes, server, found.manager, found.observation);
      });

      if (outcome === 'removed') return;

      if (outcome === 'failed') {
        if (forced) return;

        // The server goes away in any case: at least the others shall not wait for it.
        forced = true;
        await this.nodes.patch(nodeId, { forceRemove: true });
        continue;
      }

      await new Promise((resolve) => setTimeout(resolve, DRAIN_POLL_MS));
    }
  }

  // ---- joining ----

  /** Joins the nodes that are ready. `hold`: wait with the stacks until more servers are in. */
  private async joinNodes(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    manager: Manager,
  ): Promise<{ next: NextRun; hold: boolean }> {
    const outside = nodes.filter((node) => !node.dockerNodeId && node.state !== 'leaving');

    if (outside.length === 0) {
      await this.closePorts(swarm, nodes);

      return { next: null, hold: false };
    }

    const waiting = await this.waitForServers(swarm, outside, servers);
    const candidates = await this.probeAll(swarm, waiting, swarm.addressPool);

    if (candidates.length === 0) {
      await this.closePorts(swarm, nodes);

      return { next: null, hold: false };
    }

    const members = await this.membersOf(swarm);
    const inside = nodes.flatMap((node) => {
      const member = node.dockerNodeId ? members.get(node.itemId) : undefined;

      return member ? [{ member }] : [];
    });

    await this.openPorts(swarm, [...inside, ...candidates]);

    const reachable = await this.withPolicy(candidates);
    const managerMember = members.get(manager.node.itemId);
    // The manager that hands out the swarm has to let the new servers in.
    const managerWaits =
      reachable.length > 0 &&
      !!managerMember &&
      (await this.interconnect.membersWithPolicy([managerMember])).size === 0;

    if (reachable.length === 0 || managerWaits) {
      for (const { node } of reachable) await this.change(node, { state: 'waiting', reason: 'policy_pending' });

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

      await this.change(node, { state: 'joining', reason: null, error: null, address: member.address });

      const token = await this.exec(manager.server, swarmTokenScript(node.role), { sensitive: true });
      const result =
        token.code === 0 && lastLine(token)
          ? await this.exec(
              server,
              swarmJoinScript({
                swarmId: swarm.id,
                address: member.address,
                managerAddress: manager.node.address ?? members.get(manager.node.itemId)?.address ?? '',
                mtu: swarm.mtu ?? 0,
              }),
              { input: `${lastLine(token)}\n`, sensitive: true, timeoutMs: JOIN_TIMEOUT_MS },
            )
          : { ...token, stdout: '' };
      const dockerNodeId = lastLine(result);

      if (result.code !== 0 || !dockerNodeId) {
        // Never the output of the token command.
        const error = token.code === 0 ? reasonOf(result) : 'The manager gave out no join token';

        await this.failNode(swarm, candidate, 'join_failed', error, before);
        continue;
      }

      await this.markJoined(candidate, dockerNodeId);
      await this.events.happened(swarm, 'node.joined', { node: label(server), role: node.role });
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
  private nextPolicyPoll(swarmId: string, waiting: ReadonlyArray<Pick<Manager, 'node'>>): NextRun {
    const before = this.policyPolls.get(swarmId);
    const polls = new Map(waiting.map(({ node }) => [node.id, (before?.get(node.id) ?? 0) + 1]));

    this.policyPolls.set(swarmId, polls);

    return [...polls.values()].some((count) => count <= MAX_POLICY_POLLS) ? POLICY_POLL_MS : null;
  }

  /** Candidates whose servers run the policy that opens the ports of the swarm; the others show what they wait for. */
  private async withPolicy(candidates: JoinCandidate[]): Promise<JoinCandidate[]> {
    const applied = await this.interconnect.membersWithPolicy(candidates.map((candidate) => candidate.member));

    for (const { node, member } of candidates) {
      if (!applied.has(member.memberId)) {
        await this.change(node, { state: 'waiting', reason: 'policy_pending', error: null });
      } else if (node.reason === 'policy_pending') {
        await this.change(node, { state: 'planned', reason: null, error: null });
      }
    }

    return candidates.filter((candidate) => applied.has(candidate.member.memberId));
  }

  private async markJoined(candidate: JoinCandidate, dockerNodeId: string): Promise<void> {
    await this.change(candidate.node, {
      state: 'ready',
      reason: null,
      error: null,
      dockerNodeId,
      address: candidate.member.address,
      actualRole: candidate.node.role,
      joinedAt: new Date(),
    });
    this.events.resolve(target(candidate.node), SWARM_NOTICE_NODE);
  }

  private async failNode(
    swarm: ContainerSwarmEntity,
    entry: Manager,
    reason: SwarmNodeReason,
    error: string | null,
    before = entry.node.reason,
  ): Promise<void> {
    await this.change(entry.node, { state: 'failed', reason, error });

    // Tried again with every job: said once.
    if (before === reason) return;

    await this.events.happened(swarm, 'node.failed', { node: label(entry.server), reason }, error ?? reason);
    this.notifyNode(swarm, entry.node, label(entry.server));
  }

  private notifyNode(swarm: ContainerSwarmEntity, node: ContainerSwarmNodeEntity, name: string): void {
    this.events.notify(
      target(node),
      SWARM_NOTICE_NODE,
      'warning',
      { swarmId: swarm.id, swarm: swarm.name, node: name, reason: node.reason ?? 'node_down' },
      {
        en: `The server ${name} has a problem in the swarm ${swarm.name}.`,
        de: `Der Server ${name} hat ein Problem im Swarm ${swarm.name}.`,
      },
    );
  }

  /** Nodes whose servers have everything they need; the others show what they wait for. */
  private async waitForServers(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    addMembers = true,
  ): Promise<Array<Manager & { member: InterconnectMemberInfo }>> {
    const members = await this.membersOf(swarm);
    const ready: Array<Manager & { member: InterconnectMemberInfo }> = [];
    let canAdd: boolean | null = null;

    for (const node of nodes) {
      const server = servers.get(node.itemId);
      const member = members.get(node.itemId);
      let reason: SwarmNodeReason | null = server ? (server.missing[0] ?? null) : 'provisioning';
      let error: string | null = null;

      if (server && !reason && !member) {
        reason = 'not_member';
        canAdd ??= await this.interconnect.canAddMembers(swarm.userId);

        // Joins the network on its own as soon as the swarm can start.
        if (canAdd && !addMembers) reason = 'waiting_for_nodes';
        else if (canAdd) {
          try {
            await this.interconnect.ensureMember(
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
        await this.change(node, { state: 'waiting', reason, error });
        continue;
      }

      // Nothing missing any more, but the swarm may have to wait for others (the policy is checked later).
      if (node.state === 'waiting' && node.reason !== 'policy_pending')
        await this.change(node, { state: 'planned', reason: null, error: null });

      ready.push({ node, server, member });
    }

    return ready;
  }

  /** Looks at the hosts; only those that can join are returned. */
  private async probeAll(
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
          await this.leaveHost(probe.marker, entry.server);
          probe = await this.servers.probe(entry.server);
        }

        if (!probe || probe === 'docker_missing') {
          await this.change(entry.node, {
            state: 'waiting',
            reason: probe ? 'docker_missing' : 'server_unreachable',
            error: null,
          });

          return null;
        }

        const problem = probeProblem(probe, pool);

        if (problem) {
          await this.failNode(swarm, entry, problem.reason, problem.error ?? null);

          return null;
        }

        return { ...entry, probe };
      }),
    );

    return results.filter((entry): entry is JoinCandidate => !!entry);
  }

  private async membersOf(swarm: ContainerSwarmEntity): Promise<Map<string, InterconnectMemberInfo>> {
    return new Map((await this.interconnect.serverMembers([swarm.networkId])).map((member) => [member.itemId, member]));
  }

  private use(swarm: ContainerSwarmEntity) {
    return {
      networkId: swarm.networkId,
      module: CONTAINER_MANAGER_MODULE_KEY,
      ref: swarm.id,
      label: `Swarm ${swarm.name}`,
      ports: SWARM_PORTS.map((port) => ({ ...port })),
    };
  }

  /** Opens the swarm ports between the members (taken over by the servers in the background). */
  private async openPorts(
    swarm: ContainerSwarmEntity,
    entries: ReadonlyArray<{ member: InterconnectMemberInfo }>,
  ): Promise<void> {
    await this.interconnect.setUse({
      ...this.use(swarm),
      memberIds: entries.map((entry) => entry.member.memberId),
    });
  }

  /** Only members that are in the swarm keep the ports (and have to stay in the network). */
  private async closePorts(swarm: ContainerSwarmEntity, nodes: ContainerSwarmNodeEntity[]): Promise<void> {
    const members = await this.membersOf(swarm);

    await this.interconnect.setUse({
      ...this.use(swarm),
      memberIds: nodes.flatMap((node) => {
        const memberId = node.dockerNodeId ? members.get(node.itemId)?.memberId : undefined;

        return memberId ? [memberId] : [];
      }),
    });
  }

  // ---- stacks and state ----

  /**
   * Swarm starts a service again as soon as its server is back, also on data of an older snapshot. So the data is
   * compared right then, not only with the next job.
   */
  private watchReturn({ swarm, nodes }: SwarmPass, view: SwarmVolumesView): void {
    const key = `${getTenantIdOrDefault()}:${swarm.id}`;
    const known = this.returning.get(key);
    const ids = nodes
      .filter(
        ({ itemId, state, dockerNodeId }) =>
          dockerNodeId &&
          state !== 'ready' &&
          state !== 'leaving' &&
          view.copies.some((copy) => copy.itemId === itemId && !(copy.state === 'retired' && copy.held)),
      )
      .map(({ dockerNodeId }) => dockerNodeId as string)
      .sort();

    clearTimeout(known?.timer);
    this.returning.delete(key);

    if (ids.length === 0) return;

    const nodeIds = ids.join(' ');

    this.lookForReturn(key, swarm.id, nodeIds, known?.nodeIds === nodeIds ? known.since : Date.now(), MAX_RETURN_POLLS);
  }

  private lookForReturn(key: string, swarmId: string, nodeIds: string, since: number, left: number): void {
    const tenantId = getTenantIdOrDefault();
    const look = async () => {
      const result = await this.onManager(swarmId, swarmReadyNodesScript(nodeIds.split(' '))).catch(() => null);

      // Replaced by a newer pass meanwhile.
      if (this.returning.get(key)?.timer !== timer) return;

      if (result?.stdout?.trim()) this.trigger(swarmId, 0);
      else if (left > 1) this.lookForReturn(key, swarmId, nodeIds, since, left - 1);
    };
    const timer = setTimeout(
      () => void runWithTenantId(tenantId, look),
      Date.now() - since < RETURN_SLOW_AFTER_MS ? RETURN_POLL_MS : RETURN_SLOW_POLL_MS,
    );

    timer.unref?.();
    this.returning.set(key, { nodeIds, since, timer });
  }

  /** True: containers are just stopping, so another look is worth it soon. */
  private async deployStacks(pass: SwarmPass, view: SwarmVolumesView): Promise<boolean> {
    const { swarm, manager, observation } = pass;
    let stopping = false;

    for (const stack of await this.stacks.findBySwarmId(swarm.id)) {
      if (stack.state === 'removing') {
        // Never deployed: what has the name in the swarm is somebody else's.
        const result = stack.claimed
          ? await this.exec(manager.server, swarmStackRemoveScript(stack.name, ownerOf(stack)), {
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
          await this.stacks.setState(stack, 'removing', { error: reasonOf(result) });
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
          target(manager.node),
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
      (await this.stacks.findBySwarmId(swarm.id)).some(({ state, waitingSince }) => state === 'failed' || waitingSince)
    )
      return;

    // The manager that reported it may be another one than now.
    this.resolveFor(nodes, SWARM_NOTICE_STACK);
  }

  /** Before anything of the stack gets into the swarm. False: the name is taken there, or nobody answers. */
  private async claimName({ swarm, manager }: SwarmPass, stack: ContainerSwarmStackEntity): Promise<boolean> {
    const { code, stdout } = await this.exec(manager.server, swarmStackNameScript(stack.name));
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
    const isCurrent = async () =>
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

      error = result.code === 0 ? null : (reasonOf(result, 1500) ?? 'Docker could not deploy it');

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
          target(manager.node),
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
          owner: ownerOf(stack),
        })
      : swarmStackDeployScript(stack.name, services);

    return await this.exec(manager.server, script, { input, sensitive: true, timeoutMs: DEPLOY_TIMEOUT_MS });
  }

  private async updateState(
    swarm: ContainerSwarmEntity,
    servers: Map<string, SwarmServer>,
    observation: SwarmObservation,
    unsure: boolean,
  ): Promise<void> {
    const nodes = await this.nodes.findBySwarmIds([swarm.id]);
    const degraded = unsure || nodes.some((node) => node.dockerNodeId && node.state === 'unreachable');

    await this.swarms.patch(swarm.id, {
      state: degraded ? 'degraded' : 'active',
      publishedPorts: observation.ports,
      lastCheckedAt: new Date(),
      ...(swarm.error && swarm.networksReady ? { error: null } : {}),
    });

    // Managers whose services end soon: say it while something can be done.
    const facts = nodes.map((node) => ({ ...node, ending: servers.get(node.itemId)?.ending ?? false }));
    const warned = swarmWarnings(facts).some((warning) => warning === 'last_manager_ending');

    if (!warned) this.resolveFor(nodes, SWARM_NOTICE_MAJORITY);

    for (const node of facts.filter((entry) => entry.role === 'manager' && SWARM_JOINED_STATES.includes(entry.state))) {
      if (warned) {
        this.events.notify(
          target(node),
          SWARM_NOTICE_MAJORITY,
          'warning',
          { swarmId: swarm.id, swarm: swarm.name },
          {
            en: `The last manager of the swarm ${swarm.name} was cancelled. Make another node a manager.`,
            de: `Der letzte Manager des Swarms ${swarm.name} wurde gekündigt. Machen Sie einen anderen Knoten zum Manager.`,
          },
        );
      }
    }
  }

  // ---- helpers ----

  private resolveFor(nodes: ContainerSwarmNodeEntity[], ...codes: string[]): void {
    for (const node of nodes) {
      for (const code of codes) this.events.resolve(target(node), code);
    }
  }

  /** Saves a change of a node when it is one; the entity follows. */
  private async change(
    node: ContainerSwarmNodeEntity,
    patch: Parameters<ContainerSwarmNodesRepository['patch']>[1],
  ): Promise<void> {
    const differs = Object.entries(patch).some(
      ([key, value]) => (node as never as Record<string, unknown>)[key] !== value,
    );

    if (!differs) return;

    await this.nodes.patch(node.id, patch);

    if (node.state === 'leaving' && patch.state) return;

    Object.assign(node, patch);
  }

  /** Runs a script; an unreachable server is a failed command. */
  private async exec(
    server: SwarmServer,
    script: string,
    options: Parameters<ContainerSwarmServersService['run']>[2] = {},
  ): Promise<Pick<NodeExecResult, 'code' | 'stdout' | 'stderr'>> {
    return await runOnServer(this.servers, server, script, options);
  }
}

function ownerOf({ ownerModule, ownerRef }: ContainerSwarmStackEntity): { module: string; ref: string } | null {
  return ownerModule && ownerRef ? { module: ownerModule, ref: ownerRef } : null;
}

/** Not certain yet that Docker has taken the vote of the former manager. */
function isDemoting(node: ContainerSwarmNodeEntity): boolean {
  return node.role === 'worker' && node.actualRole === 'manager';
}

/** Why a manager must not be demoted now: the others could not decide anything any more. */
function demotionProblem(
  node: ContainerSwarmNodeEntity,
  nodes: readonly ContainerSwarmNodeEntity[],
  manager: Manager,
  observation: SwarmObservation,
): string | null {
  if (manager.node.id === node.id) return 'No other manager answers';

  const voters = observation.nodes
    .filter((entry) => entry.voter)
    .map((entry) => {
      const other = nodes.find(({ dockerNodeId }) => dockerNodeId === entry.dockerNodeId);

      return { id: entry.dockerNodeId, certain: entry.ready && entry.role === 'manager' && other?.state !== 'leaving' };
    });

  return keepsMajority(voters, node.dockerNodeId as string)
    ? null
    : 'Without this manager, the others would have no majority';
}

/**
 * Managers in the order they are asked: the leader first, those that are to stop being managers last. Never one from
 * before the swarm was recovered: it may speak for a swarm of its own.
 */
function managersOf(nodes: ContainerSwarmNodeEntity[], servers: Map<string, SwarmServer>): Manager[] {
  return nodes
    .filter((node) => node.dockerNodeId && !isFormerManager(node) && (node.actualRole ?? node.role) === 'manager')
    .sort((a, b) => rank(a) - rank(b))
    .flatMap((node) => {
      const server = servers.get(node.itemId);

      return server && !server.missing.includes('suspended') ? [{ node, server }] : [];
    });
}

function rank(node: ContainerSwarmNodeEntity): number {
  const stays = node.role === 'manager' ? 0 : 4;

  return stays + (node.state === 'ready' ? (node.leader ? 0 : 1) : node.state === 'unreachable' ? 2 : 3);
}

function target(node: Pick<ContainerSwarmNodeEntity, 'subscriptionId' | 'itemId'>) {
  return { subscriptionId: node.subscriptionId, itemId: node.itemId };
}

function label(server: SwarmServer | null): string {
  return server?.item.hostname?.trim() || server?.name || 'server';
}

function lastLine(result: { stdout?: string }): string {
  return (result.stdout ?? '').trim().split('\n').pop()?.trim() ?? '';
}

/** Docker's explanation, shortened. */
function reasonOf(result: { stderr?: string }, max = 300): string | null {
  const text = (result.stderr ?? '')
    .split('\n')
    .map((line) => line.replace(/^Error response from daemon:\s*/i, '').trim())
    .filter(Boolean)
    .join('\n')
    .replace(/SWMTKN-[A-Za-z0-9-]+/g, 'token')
    .replace(/\/tmp\/tmp\.[A-Za-z0-9]+/g, 'compose.yaml');

  return text ? text.slice(-max) : null;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function without(candidates: readonly JoinCandidate[], reachable: readonly JoinCandidate[]): JoinCandidate[] {
  return candidates.filter((candidate) => !reachable.includes(candidate));
}
