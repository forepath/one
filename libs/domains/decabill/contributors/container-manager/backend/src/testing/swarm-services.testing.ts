/// <reference types="jest" />
import { INTERCONNECT_API } from '@decabill/interconnect-api';
import {
  ADDON_MODULES,
  ADDON_OFFERS,
  AUDIT_LOG,
  EVENTS,
  NOTICES,
  PORT_CLAIMS,
  type PortClaim,
} from '@forepath/decabill/backend/util-contributor-host';

import { ContainerSwarmReconcileJob } from '../jobs/container-swarm-reconcile.job';
import { ContainerSwarmChangesRepository } from '../repositories/container-swarm-changes.repository';
import { ContainerSwarmNodesRepository } from '../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../repositories/container-swarm-stacks.repository';
import { ContainerSwarmVolumesRepository } from '../repositories/container-swarm-volumes.repository';
import { ContainerSwarmsRepository } from '../repositories/container-swarms.repository';
import { ContainerSwarmsApiService } from '../services/api/container-swarms-api.service';
import { ContainerComposeFilesService } from '../services/projects/container-compose-files.service';
import { ContainerSwarmManagerCommandsService } from '../services/stacks/container-swarm-manager-commands.service';
import { ContainerSwarmOwnedStacksService } from '../services/stacks/container-swarm-owned-stacks.service';
import { ContainerSwarmStackChecksService } from '../services/stacks/container-swarm-stack-checks.service';
import { ContainerSwarmStackDeployService } from '../services/stacks/container-swarm-stack-deploy.service';
import { ContainerSwarmStackFilesService } from '../services/stacks/container-swarm-stack-files.service';
import { ContainerSwarmStackPlacementService } from '../services/stacks/container-swarm-stack-placement.service';
import { ContainerSwarmStackPreparationService } from '../services/stacks/container-swarm-stack-preparation.service';
import { ContainerSwarmStackRowsService } from '../services/stacks/container-swarm-stack-rows.service';
import { ContainerSwarmStackServicesService } from '../services/stacks/container-swarm-stack-services.service';
import { ContainerSwarmStacksService } from '../services/stacks/container-swarm-stacks.service';
import { ContainerSwarmAccessService } from '../services/swarms/container-swarm-access.service';
import { ContainerSwarmEventsService } from '../services/swarms/container-swarm-events.service';
import { ContainerSwarmJoiningService } from '../services/swarms/container-swarm-joining.service';
import { ContainerSwarmLeaseService } from '../services/swarms/container-swarm-lease.service';
import { ContainerSwarmLeavingService } from '../services/swarms/container-swarm-leaving.service';
import { ContainerSwarmLifecycleService } from '../services/swarms/container-swarm-lifecycle.service';
import { ContainerSwarmManagersService } from '../services/swarms/container-swarm-managers.service';
import { ContainerSwarmNetworksService } from '../services/swarms/container-swarm-networks.service';
import { ContainerSwarmNodeStateService } from '../services/swarms/container-swarm-node-state.service';
import { ContainerSwarmNodeSyncService } from '../services/swarms/container-swarm-node-sync.service';
import { ContainerSwarmNodesService } from '../services/swarms/container-swarm-nodes.service';
import { ContainerSwarmPortsService } from '../services/swarms/container-swarm-ports.service';
import { ContainerSwarmQueriesService } from '../services/swarms/container-swarm-queries.service';
import { ContainerSwarmReconcilerService } from '../services/swarms/container-swarm-reconciler.service';
import { ContainerSwarmRecoveryService } from '../services/swarms/container-swarm-recovery.service';
import { ContainerSwarmRejoiningService } from '../services/swarms/container-swarm-rejoining.service';
import { ContainerSwarmReturnWatchService } from '../services/swarms/container-swarm-return-watch.service';
import { ContainerSwarmRolesService } from '../services/swarms/container-swarm-roles.service';
import { ContainerSwarmScheduleService } from '../services/swarms/container-swarm-schedule.service';
import { ContainerSwarmServersService } from '../services/swarms/container-swarm-servers.service';
import { ContainerSwarmStartService } from '../services/swarms/container-swarm-start.service';
import { ContainerSwarmTeardownService } from '../services/swarms/container-swarm-teardown.service';
import { ContainerSwarmStoragePlanService } from '../services/volumes/container-swarm-storage-plan.service';
import { ContainerSwarmVolumeActionsService } from '../services/volumes/container-swarm-volume-actions.service';
import { ContainerSwarmVolumeAnswersService } from '../services/volumes/container-swarm-volume-answers.service';
import { ContainerSwarmVolumeCopiesService } from '../services/volumes/container-swarm-volume-copies.service';
import { ContainerSwarmVolumeDeletionsService } from '../services/volumes/container-swarm-volume-deletions.service';
import { ContainerSwarmVolumeEffectsService } from '../services/volumes/container-swarm-volume-effects.service';
import { ContainerSwarmVolumeHostsService } from '../services/volumes/container-swarm-volume-hosts.service';
import { ContainerSwarmVolumeMovesService } from '../services/volumes/container-swarm-volume-moves.service';
import { ContainerSwarmVolumePinsService } from '../services/volumes/container-swarm-volume-pins.service';
import { ContainerSwarmVolumePlacementService } from '../services/volumes/container-swarm-volume-placement.service';
import { ContainerSwarmVolumeQueriesService } from '../services/volumes/container-swarm-volume-queries.service';
import { ContainerSwarmVolumeRemovalService } from '../services/volumes/container-swarm-volume-removal.service';
import { ContainerSwarmVolumeReportService } from '../services/volumes/container-swarm-volume-report.service';
import { ContainerSwarmVolumeStateService } from '../services/volumes/container-swarm-volume-state.service';
import { ContainerSwarmVolumeTransferService } from '../services/volumes/container-swarm-volume-transfer.service';
import { ContainerSwarmVolumesService } from '../services/volumes/container-swarm-volumes.service';

import { InlineComposeFilesService } from './compose-files.testing';
import { createServices } from './create-services.testing';
import { NETWORK, USER } from './swarm-fixtures.testing';
import type { Host } from './swarm-hosts.testing';
import { swarmRows } from './swarm-rows.testing';
import type { World } from './swarm-world.testing';

/** All services of swarms over servers, Docker and tables that only exist in memory. */
export class SwarmServices {
  readonly rows = swarmRows(this.world);
  readonly servers = {
    find: async (_subscriptionId: string, itemId: string) => {
      const host = this.world.hosts.find((entry) => entry.id === itemId);

      return host && !host.deleted ? this.world.server(host) : null;
    },
    mapByItemId: async (list: Array<{ itemId: string }>) =>
      new Map(
        this.world.hosts
          .filter((host) => !host.deleted && list.some((node) => node.itemId === host.id))
          .map((host) => [host.id, this.world.server(host)]),
      ),
    listByUser: async () => this.world.hosts.filter((host) => !host.deleted).map((host) => this.world.server(host)),
    listDeleted: async (_userId: string, ids: string[]) =>
      new Set(this.world.hosts.filter((host) => host.deleted && ids.includes(host.id)).map((host) => host.id)),
    run: async (server: { item: { id: string } }, script: string, options: { input?: string } = {}) =>
      this.world.run(this.world.hosts.find((host) => host.id === server.item.id) as Host, script, options.input),
    probe: async (server: { item: { id: string } }) =>
      this.world.probe(this.world.hosts.find((host) => host.id === server.item.id) as Host),
    isBack: () => undefined,
  };
  readonly interconnect = {
    listNetworks: async () => [{ id: NETWORK, userId: USER, name: 'office', ipv4Cidr: '10.200.0.0/24' }],
    listNetworksByIds: async (ids: string[]) =>
      ids.includes(NETWORK) ? [{ id: NETWORK, userId: USER, name: 'office', ipv4Cidr: '10.200.0.0/24' }] : [],
    serverMembers: async () =>
      this.world.hosts
        .filter((host) => host.member)
        .map((host) => ({
          memberId: host.id,
          networkId: NETWORK,
          itemId: host.id,
          address: host.address,
          status: 'active',
        })),
    canAddMembers: async () => true,
    ensureMember: jest.fn(async (_network: string, target: { itemId: string }) => {
      (this.world.hosts.find((host) => host.id === target.itemId) as Host).member = true;
    }),
    effectiveMtu: async () => 1420,
    reservedCidrs: async () => ['10.200.0.0/16'],
    setUse: async (use: { ref: string; memberIds: string[] }) => {
      this.world.uses.set(use.ref, { memberIds: use.memberIds });
    },
    membersWithPolicy: async (members: Array<{ memberId: string }>) =>
      new Set(members.map((member) => member.memberId).filter((id) => !this.world.withoutPolicy.has(id))),
    removeUse: async (_module: string, ref: string) => void this.world.uses.delete(ref),
  };
  private readonly sink = {
    forModule: (_module: string, { itemId }: { itemId?: string } = {}) => {
      const name = ({ code }: { code: string }): string => code.split('.')[1] as string;

      return Object.assign(
        (notice: { code: string }) => {
          this.world.notices.push(name(notice));
          this.world.openNotices.add(`${itemId} ${name(notice)}`);
        },
        {
          resolve: (notice: { code: string }) => {
            this.world.resolved.push(name(notice));
            this.world.openNotices.delete(`${itemId} ${name(notice)}`);
          },
        },
      );
    },
  };
  private readonly audit = { log: jest.fn(async (entry: unknown) => void this.world.published.push(entry)) };
  private readonly publisher = { publish: jest.fn((...args: unknown[]) => void this.world.published.push(args)) };
  readonly offering = { findAvailableModuleKeys: jest.fn(async (_user: string, keys: string[]) => keys.slice(0, 1)) };
  readonly files = new InlineComposeFilesService();
  /** Ports that other add-ons take on a server. */
  readonly claims = new Map<string, PortClaim[]>();
  private readonly get = createServices([
    [ContainerSwarmVolumesRepository, this.rows.volumes],
    [ContainerSwarmsRepository, this.rows.swarms],
    [ContainerSwarmNodesRepository, this.rows.nodes],
    [ContainerSwarmStacksRepository, this.rows.stacks],
    [ContainerSwarmChangesRepository, this.rows.changes],
    [ContainerSwarmServersService, this.servers],
    [ContainerComposeFilesService, this.files],
    [INTERCONNECT_API, this.interconnect],
    [AUDIT_LOG, this.audit],
    [EVENTS, this.publisher],
    [NOTICES, this.sink],
    [ADDON_OFFERS, this.offering],
    [
      ADDON_MODULES,
      { get: (key: string) => (key === 'application-store' ? { displayName: 'Applications' } : undefined) },
    ],
    [PORT_CLAIMS, { listClaimsOfOthers: async (_key: string, itemId: string) => this.claims.get(itemId) ?? [] }],
  ]);
  readonly reconcileJob = this.get(ContainerSwarmReconcileJob);
  readonly events = this.get(ContainerSwarmEventsService);
  readonly recovery = this.get(ContainerSwarmRecoveryService);
  readonly networks = this.get(ContainerSwarmNetworksService);
  readonly schedule = this.get(ContainerSwarmScheduleService);
  readonly lease = this.get(ContainerSwarmLeaseService);
  readonly managers = this.get(ContainerSwarmManagersService);
  readonly nodeState = this.get(ContainerSwarmNodeStateService);
  readonly ports = this.get(ContainerSwarmPortsService);
  readonly joining = this.get(ContainerSwarmJoiningService);
  readonly starting = this.get(ContainerSwarmStartService);
  readonly nodeSync = this.get(ContainerSwarmNodeSyncService);
  readonly roles = this.get(ContainerSwarmRolesService);
  readonly rejoining = this.get(ContainerSwarmRejoiningService);
  readonly leaving = this.get(ContainerSwarmLeavingService);
  readonly teardown = this.get(ContainerSwarmTeardownService);
  readonly stackDeploy = this.get(ContainerSwarmStackDeployService);
  readonly returnWatch = this.get(ContainerSwarmReturnWatchService);
  readonly reconciler = this.get(ContainerSwarmReconcilerService);
  readonly swarmAccess = this.get(ContainerSwarmAccessService);
  readonly queries = this.get(ContainerSwarmQueriesService);
  readonly lifecycle = this.get(ContainerSwarmLifecycleService);
  readonly swarmNodes = this.get(ContainerSwarmNodesService);
  readonly stackActions = this.get(ContainerSwarmStacksService);
  readonly ownedStacks = this.get(ContainerSwarmOwnedStacksService);
  readonly stackFiles = this.get(ContainerSwarmStackFilesService);
  readonly stackServices = this.get(ContainerSwarmStackServicesService);
  readonly volumeActions = this.get(ContainerSwarmVolumeActionsService);
  readonly managerCommands = this.get(ContainerSwarmManagerCommandsService);
  readonly preparation = this.get(ContainerSwarmStackPreparationService);
  readonly preparationRows = this.get(ContainerSwarmStackRowsService);
  readonly preparationChecks = this.get(ContainerSwarmStackChecksService);
  readonly preparationPlacement = this.get(ContainerSwarmStackPlacementService);
  readonly volumeHosts = this.get(ContainerSwarmVolumeHostsService);
  readonly storagePlan = this.get(ContainerSwarmStoragePlanService);
  readonly volumeQueries = this.get(ContainerSwarmVolumeQueriesService);
  readonly volumeEffects = this.get(ContainerSwarmVolumeEffectsService);
  readonly volumeAnswers = this.get(ContainerSwarmVolumeAnswersService);
  readonly volumeMoves = this.get(ContainerSwarmVolumeMovesService);
  readonly volumeRemoval = this.get(ContainerSwarmVolumeRemovalService);
  readonly volumeSync = this.get(ContainerSwarmVolumesService);
  readonly volumeState = this.get(ContainerSwarmVolumeStateService);
  readonly pins = this.get(ContainerSwarmVolumePinsService);
  readonly copies = this.get(ContainerSwarmVolumeCopiesService);
  readonly volumePlacement = this.get(ContainerSwarmVolumePlacementService);
  readonly volumeTransfer = this.get(ContainerSwarmVolumeTransferService);
  readonly volumeReport = this.get(ContainerSwarmVolumeReportService);
  readonly volumeDeletions = this.get(ContainerSwarmVolumeDeletionsService);
  readonly swarmsApi = this.get(ContainerSwarmsApiService);

  constructor(private readonly world: World) {
    this.reconciler.onModuleInit();
  }

  /** As at the end of the process: nothing is done in the background any more. */
  readonly stop = (): void => {
    this.schedule.onModuleDestroy();
    this.returnWatch.onModuleDestroy();
  };
}

export function setup(world: World): SwarmServices {
  return new SwarmServices(world);
}
