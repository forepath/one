import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import {
  SWARM_JOINED_STATES,
  SWARM_NOTICE_MAJORITY,
  SWARM_NOTICE_UNREACHABLE,
} from '../../constants/container-swarm.constants';
import { SWARM_ROTATE_TOKENS_SCRIPT, SWARM_START_FORGOTTEN_SCRIPT } from '../../constants/swarm-scripts.constants';
import { DEBOUNCE_MS, DRAIN_POLL_MS, JOIN_TIMEOUT_MS, REJOIN_POLL_MS } from '../../constants/swarm-timing.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';
import type { SwarmObservation } from '../../types/swarm-state.types';
import type { NextRun, SwarmPass, SwarmServer } from '../../types/swarms.types';
import { message } from '../../utils/errors.utils';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { swarmWarnings } from '../../utils/swarms/swarm-managers.utils';
import { dockerReasonOf, noticeTargetOf } from '../../utils/swarms/swarm-nodes.utils';
import { swarmNetworksScript } from '../../utils/swarms/swarm-setup-scripts.utils';
import { ContainerSwarmStackDeployService } from '../stacks/container-swarm-stack-deploy.service';
import { ContainerSwarmVolumesService } from '../volumes/container-swarm-volumes.service';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmJoiningService } from './container-swarm-joining.service';
import { ContainerSwarmLeaseService } from './container-swarm-lease.service';
import { ContainerSwarmLeavingService } from './container-swarm-leaving.service';
import { ContainerSwarmManagersService } from './container-swarm-managers.service';
import { ContainerSwarmNodeStateService } from './container-swarm-node-state.service';
import { ContainerSwarmNodeSyncService } from './container-swarm-node-sync.service';
import { ContainerSwarmRecoveryService } from './container-swarm-recovery.service';
import { ContainerSwarmRejoiningService } from './container-swarm-rejoining.service';
import { ContainerSwarmReturnWatchService } from './container-swarm-return-watch.service';
import { ContainerSwarmRolesService } from './container-swarm-roles.service';
import { ContainerSwarmScheduleService } from './container-swarm-schedule.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';
import { ContainerSwarmStartService } from './container-swarm-start.service';

const BUSY_RETRY_MS = 10_000;
/** Containers that still stop are looked at this often, for this long; then it is reported (and still waited for). */
const STOPPING_POLL_MS = 5_000;

/**
 * Brings swarms to what the customer defined: waits for the servers, creates the swarm, joins and removes nodes,
 * applies roles and availability and deploys stacks. Works in short steps whose progress is in the database, so it
 * goes on after a restart; one process works on a swarm at a time (lease). Triggered by changes and by a job.
 */
@Injectable()
export class ContainerSwarmReconcilerService implements OnModuleInit {
  private readonly logger = new Logger(ContainerSwarmReconcilerService.name);

  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly events: ContainerSwarmEventsService,
    private readonly recovery: ContainerSwarmRecoveryService,
    private readonly volumeSync: ContainerSwarmVolumesService,
    private readonly schedule: ContainerSwarmScheduleService,
    private readonly lease: ContainerSwarmLeaseService,
    private readonly managers: ContainerSwarmManagersService,
    private readonly nodeState: ContainerSwarmNodeStateService,
    private readonly joining: ContainerSwarmJoiningService,
    private readonly starting: ContainerSwarmStartService,
    private readonly nodeSync: ContainerSwarmNodeSyncService,
    private readonly roles: ContainerSwarmRolesService,
    private readonly rejoining: ContainerSwarmRejoiningService,
    private readonly leaving: ContainerSwarmLeavingService,
    private readonly stackDeploy: ContainerSwarmStackDeployService,
    private readonly returnWatch: ContainerSwarmReturnWatchService,
  ) {}

  onModuleInit(): void {
    this.schedule.callWhenDue((swarmId) => this.reconcile(swarmId));
  }

  /** One pass over a swarm; schedules the next one when work is left. Never throws. */
  async reconcile(swarmId: string): Promise<void> {
    try {
      const next = await this.lease.withLease(swarmId, () => this.pass(swarmId));

      if (next === 'busy') this.schedule.trigger(swarmId, BUSY_RETRY_MS);
      else if (next !== null) this.schedule.trigger(swarmId, next);
    } catch (error: unknown) {
      this.logger.warn(`Swarm ${swarmId} could not be brought up to date: ${message(error)}`);
    }
  }

  private async pass(swarmId: string): Promise<NextRun> {
    const swarm = await this.swarms.findById(swarmId);

    if (!swarm) {
      this.joining.forget(swarmId);
      this.rejoining.forget(swarmId);
      this.roles.forget(swarmId);
      this.nodeSync.forget(swarmId);

      return null;
    }

    await this.swarms.patch(swarmId, { lastCheckedAt: new Date() });

    const nodes = await this.nodes.listBySwarmIds([swarmId]);

    if (swarm.state === 'dissolving') return await this.leaving.dissolve(swarm, nodes);

    const servers = await this.servers.mapByItemId(nodes);

    if (swarm.state === 'recovering') return await this.recovery.proceed(swarm, nodes, servers);

    return swarm.clusterId
      ? await this.maintain(swarm, nodes, servers)
      : await this.starting.start(swarm, nodes, servers);
  }

  private async maintain(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<NextRun> {
    const found = await this.managers.findManager(nodes, servers);

    if (!found) return await this.withoutManager(swarm, nodes, servers);

    const { manager, observation } = found;
    let next: NextRun = null;
    const soon = (delay: NextRun): void => {
      if (delay !== null) next = next === null ? delay : Math.min(next, delay);
    };

    // Reported for one server, while another one may answer now.
    this.nodeState.resolveFor(nodes, SWARM_NOTICE_UNREACHABLE);

    if (!swarm.networksReady && swarm.mtu) {
      const result = await runOnServer(this.servers, manager.server, swarmNetworksScript(swarm.mtu), {
        timeoutMs: JOIN_TIMEOUT_MS,
      });

      if (result.code !== 0) {
        await this.swarms.patch(swarm.id, { error: dockerReasonOf(result) });

        return null;
      }

      await this.swarms.patch(swarm.id, { networksReady: true, error: null });
    }

    if (swarm.state === 'unreachable') this.nodeSync.startSettling(swarm.id);

    const unsure = await this.nodeSync.syncNodes(swarm, nodes, servers, observation);

    if (unsure) soon(REJOIN_POLL_MS);

    soon(await this.rejoining.bringBack(swarm, nodes, servers, manager, observation));
    soon(await this.roles.applyRoles(swarm, nodes, servers, manager, observation));

    for (const node of nodes.filter((entry) => entry.state === 'leaving')) {
      const outcome = await this.leaving.removeNode(
        swarm,
        node,
        nodes,
        servers.get(node.itemId) ?? null,
        manager,
        observation,
      );

      if (outcome === 'draining') soon(DRAIN_POLL_MS);
      else if (outcome === 'removed') soon(DEBOUNCE_MS);
    }

    const joining = await this.joining.joinNodes(swarm, nodes, servers, manager);

    soon(joining.next);

    if ((await this.swarms.findById(swarm.id))?.rotateTokens) {
      const result = await runOnServer(this.servers, manager.server, SWARM_ROTATE_TOKENS_SCRIPT, { sensitive: true });

      if (result.code === 0) await this.swarms.patch(swarm.id, { rotateTokens: false });
    }

    const pass: SwarmPass = { swarm, nodes, servers, manager, observation };
    const { view, next: followUp } = await this.volumeSync.sync(pass);

    soon(followUp);

    this.returnWatch.watchReturn(pass, view);

    // The first containers are spread over all nodes that are ready to join.
    if (!joining.hold && (await this.stackDeploy.deployStacks(pass, view))) soon(STOPPING_POLL_MS);

    if (observation.forgotten.length > 0) await runOnServer(this.servers, manager.server, SWARM_START_FORGOTTEN_SCRIPT);

    await this.updateState(swarm, servers, observation, unsure);

    return next;
  }

  private async withoutManager(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<NextRun> {
    const joined = nodes.filter((node) => node.dockerNodeId);

    // Every server of the swarm is gone: the definition stays and starts anew.
    if (joined.length === 0) {
      await this.leaving.dropUnjoined(swarm, nodes, servers);
      await this.starting.resetToPlanned(swarm);

      return DEBOUNCE_MS;
    }

    await this.leaving.dropUnjoined(swarm, nodes, servers);

    // Docker may count other managers than Decabill does, so the servers themselves say what is the case.
    const lost = await this.nodeSync.recordHosts(swarm, joined, servers);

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
          noticeTargetOf(first),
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

  private async updateState(
    swarm: ContainerSwarmEntity,
    servers: Map<string, SwarmServer>,
    observation: SwarmObservation,
    unsure: boolean,
  ): Promise<void> {
    const nodes = await this.nodes.listBySwarmIds([swarm.id]);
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

    if (!warned) this.nodeState.resolveFor(nodes, SWARM_NOTICE_MAJORITY);

    for (const node of facts.filter((entry) => entry.role === 'manager' && SWARM_JOINED_STATES.includes(entry.state))) {
      if (warned) {
        this.events.notify(
          noticeTargetOf(node),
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
}
