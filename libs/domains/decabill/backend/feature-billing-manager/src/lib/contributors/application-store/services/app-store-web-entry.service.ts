import { createHash, randomUUID } from 'node:crypto';

import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import { renderWebGateway, swarmWebNetworkName, webGatewayProject } from '@forepath/decabill/shared/util-app-store';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { ContainerManagerModuleApi } from '../../container-manager/services/container-manager-module-api.service';
import { ContainerSwarmModuleApi } from '../../container-manager/services/container-swarm-module-api.service';
import { inBackground, inParallel } from '../../container-manager/utils/background-work.utils';
import { APP_STORE_MODULE_KEY, INGRESS_INSTALLATION_NAME } from '../constants/application-store.constants';
import type { AppStoreInstallationEntity, AppStoreSwarmInstallation } from '../entities/app-store-installation.entity';
import type { AppStoreWebCleanupEntity, WebCleanupKind } from '../entities/app-store-web-cleanup.entity';
import type { AppStoreWebEntryEntity, WebEntryServer } from '../entities/app-store-web-entry.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../repositories/app-store-operations.repository';
import { AppStoreSwarmChangesRepository } from '../repositories/app-store-swarm-changes.repository';
import { AppStoreWebCleanupsRepository, type WebCleanup } from '../repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from '../repositories/app-store-web-entries.repository';
import { errorMessage } from '../utils/app-store-errors.utils';
import { gatewayStatesScript, ingressImage, parseGatewayStates } from '../utils/app-store-swarm-gateway.utils';

import type { AppStoreServiceContext } from './app-store-access.service';
import { AppStoreOperationsService } from './app-store-operations.service';
import { AppStorePlannerService } from './app-store-planner.service';
import { AppStoreSwarmAccessService, type AppStoreSwarmContext } from './app-store-swarm-access.service';

/** Kept alive while the work goes on; a process that stopped is replaced after it. */
const LEASE_SECONDS = 3 * 60;
const HEARTBEAT_MS = 45_000;
/** A gateway that stopped is found after this time. */
const CHECK_INTERVAL_MS = 2 * 60_000;
/** A server that does not answer is not asked in every run. */
const RETRY_INTERVAL_MS = 60_000;
/** The servers of a swarm can be changed while the work goes on. */
const MAX_ROUNDS = 3;

export const hasWebAddress = ({ bindings }: Pick<AppStoreInstallationEntity, 'bindings'>): boolean =>
  Object.values(bindings.http ?? {}).some(({ enabled }) => enabled);

/** Nothing is wrong, something else has to finish first. */
class NotYetError extends Error {}

type Target = Awaited<ReturnType<ContainerManagerModuleApi['target']>>;

/**
 * Brings the web addresses of a swarm to its entry server: the shared ingress of the server, a gateway beside it for
 * every application, and the DNS records. `sync` compares and repairs, so it can be called at any time. Each application
 * is handled by itself: what goes wrong with one is noted there and keeps none of the others from working.
 *
 * What has to be taken away later is written down first (see {@link AppStoreWebCleanupEntity}); gateways that belong to
 * no application any more are also found by looking.
 */
@Injectable()
export class AppStoreWebEntryService {
  private readonly logger = new Logger(AppStoreWebEntryService.name);

  constructor(
    private readonly entries: AppStoreWebEntriesRepository,
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly changes: AppStoreSwarmChangesRepository,
    private readonly cleanups: AppStoreWebCleanupsRepository,
    private readonly access: AppStoreSwarmAccessService,
    private readonly planner: AppStorePlannerService,
    private readonly runner: AppStoreOperationsService,
    private readonly containers: ContainerManagerModuleApi,
    private readonly swarms: ContainerSwarmModuleApi,
    @Optional() @Inject(DNS_MANAGER_API) private readonly dnsApi?: DnsManagerApi,
  ) {}

  /**
   * Job: entries with work to do, the health of those without, and what is left of swarms that are gone. Returns the
   * swarms whose entry server got a problem or has none any more.
   */
  async reconcile(now = Date.now()): Promise<string[]> {
    const changed: string[] = [];
    const open = new Set(await this.cleanups.swarmIds());
    const due: AppStoreWebEntryEntity[] = [];

    for (const entry of await this.entries.findAll()) {
      const age = now - (entry.checkedAt?.getTime() ?? 0);
      const interval = entry.state === 'ready' && !open.has(entry.swarmId) ? CHECK_INTERVAL_MS : RETRY_INTERVAL_MS;

      open.delete(entry.swarmId);

      if (age >= interval || (await this.isBack(entry))) due.push(entry);
    }

    await inBackground(
      async () =>
        await inParallel(
          due,
          (entry) => entry.servers[0]?.itemId ?? entry.swarmId,
          async (entry) => {
            await this.sync(entry.swarmId).catch((error: unknown) =>
              this.logger.warn(`Web entry of swarm ${entry.swarmId} not checked: ${errorMessage(error)}`),
            );

            const next = await this.entries.find(entry.swarmId);

            if (next && (next.state === 'problem') !== (entry.state === 'problem')) changed.push(entry.swarmId);
          },
        ),
    );
    await inBackground(
      async () =>
        await inParallel(
          [...open],
          (swarmId) => swarmId,
          async (swarmId) => await this.cleanUp(swarmId),
        ),
    );

    return changed;
  }

  /** What kept the server from taking the web addresses is over: nobody should wait for the next regular look. */
  private async isBack({ swarmId, servers, state, problem }: AppStoreWebEntryEntity): Promise<boolean> {
    const server = servers[0];

    if (state !== 'problem' || !server || !problem || problem === 'failed') return false;

    const context = await this.access.find(swarmId);

    return !!context && !this.access.entryProblem(context, server);
  }

  /** False: another process works on it. */
  async sync(swarmId: string): Promise<boolean> {
    const token = randomUUID();

    if (!(await this.entries.lease(swarmId, token, LEASE_SECONDS))) {
      if (await this.entries.find(swarmId)) return false;

      // Without an entry nobody puts anything on a server: no lease is needed.
      await this.cleanUp(swarmId);

      return true;
    }

    const heartbeat = setInterval(
      () => void this.entries.beat(swarmId, token, LEASE_SECONDS).catch(() => undefined),
      HEARTBEAT_MS,
    );

    try {
      for (let round = 0; round < MAX_ROUNDS; round += 1) {
        const entry = await this.entries.find(swarmId);

        if (!entry || (await this.syncEntry(entry, token))) break;
      }

      return true;
    } finally {
      clearInterval(heartbeat);
      await this.entries.release(swarmId, token);
    }
  }

  /** DNS records and random addresses of an installation go to its entry server. */
  async applyNames(
    installation: AppStoreSwarmInstallation,
    service: AppStoreServiceContext,
    /** Who asked: staff may write where the customer may not. */
    actor: { asAdmin: boolean },
    log: string[] = [],
  ): Promise<void> {
    const server = { subscriptionId: service.subscription.id, itemId: service.item.id };
    const former = installation.webServer;

    if (former && former.itemId !== server.itemId) {
      await this.removeOwnedRecords(former.subscriptionId, installation.id);
      await this.planner.moveLeases(former.itemId, server.itemId, installation.id);
    }

    await this.runner.applyDns(service, installation, actor, log);

    if (former?.itemId !== server.itemId) {
      installation.webServer = server;
      await this.installations.updateStatus(installation.id, { webServer: server });
    }
  }

  /** What an installation may have outside of its stack, for the time after it is gone. */
  async leftovers(installation: AppStoreSwarmInstallation): Promise<WebCleanup[]> {
    const entry = await this.entries.find(installation.swarmId);
    const servers = new Map(
      [installation.webServer, ...(entry?.servers ?? [])].flatMap((server) =>
        server ? [[server.itemId, server] as const] : [],
      ),
    );

    // Random addresses are taken with the request, everything else comes with the first deployment.
    if (servers.size === 0) return hasWebAddress(installation) ? [leftover('network', installation)] : [];

    return [
      ...[...servers.values()].flatMap((server) => [
        leftover('gateway', installation, server),
        leftover('names', installation, server),
      ]),
      leftover('network', installation),
    ];
  }

  /**
   * An entry server is deleted: its address may soon belong to somebody else, so no name may lead there any more. The
   * names themselves stay with the applications until another server is chosen. False: something does not work yet and
   * is repeated.
   */
  async serverGoes(subscriptionId: string, itemId?: string): Promise<boolean> {
    const apps = (await this.installations.findAllInSwarms()).filter(
      ({ webServer }) => webServer?.subscriptionId === subscriptionId && (!itemId || webServer.itemId === itemId),
    );

    await this.cleanups.add(apps.map((app) => leftover('records', app, app.webServer as WebEntryServer)));

    const ids = new Set(apps.map(({ id }) => id));
    let done = true;

    for (const swarmId of new Set(apps.map((app) => app.swarmId))) {
      for (const cleanup of await this.cleanups.find(swarmId)) {
        if (cleanup.kind !== 'records' || !ids.has(cleanup.installationId)) continue;

        done = (await this.attempt(cleanup, async () => await this.removeRecords(cleanup))) && done;
      }
    }

    return done;
  }

  /** Records of the customer's own domains, and those of random addresses; the addresses stay. */
  private async removeRecords({ subscriptionId, itemId, installationId }: AppStoreWebCleanupEntity): Promise<boolean> {
    await this.removeOwnedRecords(subscriptionId as string, installationId);
    await this.planner.unpublishLeases(itemId as string, installationId);

    return true;
  }

  /** The DNS add-on goes on after an error of a provider and only tells how many records it removed. */
  private async removeOwnedRecords(subscriptionId: string, installationId: string): Promise<void> {
    const owner = this.planner.owner(installationId);

    await this.dnsApi?.removeOwnedRecords(subscriptionId, owner);

    const left = (await this.dnsApi?.listOwnedRecords(subscriptionId, owner.module)) ?? [];

    if (left.some(({ ownerRef }) => ownerRef === owner.ref))
      throw new Error('The DNS provider did not remove all records');
  }

  // ---- what is no longer needed ----

  /** Each by itself; what fails stays written down. Gateways first: they hold the networks. */
  private async cleanUp(swarmId: string): Promise<void> {
    const cleanups = await this.cleanups.find(swarmId);

    if (cleanups.length === 0) return;

    const context = await this.access.find(swarmId);

    for (const kind of CLEANUP_ORDER) {
      for (const cleanup of cleanups.filter((entry) => entry.kind === kind)) {
        await this.attempt(cleanup, async () => await this.takeAway(cleanup, context));
      }
    }
  }

  private async attempt(cleanup: AppStoreWebCleanupEntity, work: () => Promise<boolean>): Promise<boolean> {
    try {
      const done = await work();

      if (done) await this.cleanups.delete(cleanup.id);

      return done;
    } catch (error) {
      this.logger.warn(
        `${CLEANUP_NAMES[cleanup.kind]} of application ${cleanup.installationId} in swarm ${cleanup.swarmId} not removed yet: ${errorMessage(error)}`,
      );

      return false;
    }
  }

  /** True: it is gone, or needed again. */
  private async takeAway(cleanup: AppStoreWebCleanupEntity, context: AppStoreSwarmContext | null): Promise<boolean> {
    const { kind, swarmId, installationId } = cleanup;
    const installation = (await this.installations.findById(installationId)) as AppStoreSwarmInstallation | null;

    if (kind === 'network') return await this.removeNetwork(swarmId, installationId, installation, context);

    const server = { subscriptionId: cleanup.subscriptionId as string, itemId: cleanup.itemId as string };
    const wanted = !!installation && hasWebAddress(installation) && installation.status !== 'removing';
    const used = !!context?.entry?.servers.some(({ itemId }) => itemId === server.itemId);

    if (kind === 'gateway') {
      if (wanted && used) return true;

      if (!(await this.access.isGone(server))) {
        await this.removeGateway(await this.containers.target(server.subscriptionId, server.itemId), installationId);
      }

      await this.changes.releaseNames(swarmId, installationId, server.itemId);

      return true;
    }

    if (kind === 'names') {
      if (wanted) return true;

      await this.removeRecords(cleanup);
      await this.planner.releaseLeases(server.itemId, installationId);

      return true;
    }

    // It has another server now and took everything along, or this one is in use again.
    if (installation && installation.webServer?.itemId !== server.itemId) return true;

    if (wanted && used && installation.status !== 'failed' && !(await this.access.isGone(server))) return true;

    if (installation && (await this.operations.findOpenByInstallation(installationId))) return false;

    return await this.removeRecords(cleanup);
  }

  private async removeNetwork(
    swarmId: string,
    installationId: string,
    installation: AppStoreSwarmInstallation | null,
    context: AppStoreSwarmContext | null,
  ): Promise<boolean> {
    // It went with the swarm.
    if (!context) return true;

    if (installation) {
      if (hasWebAddress(installation) && installation.status !== 'failed') return true;

      if (await this.operations.findOpenByInstallation(installationId)) return false;
    }

    // Containers that stop keep it for a while. What a failed installation left running has it until it is removed.
    return (await this.swarms.removeNetwork(swarmId, swarmWebNetworkName(installationId))) || !!installation;
  }

  // ---- comparing and repairing ----

  /** False: the servers were changed meanwhile, or another process took over. */
  private async syncEntry(entry: AppStoreWebEntryEntity, token: string): Promise<boolean> {
    const { swarmId } = entry;
    const context = await this.access.find(swarmId);

    if (!context && entry.servers.length > 0) {
      // The swarm is gone. Its applications are forgotten elsewhere, and first: they know what they have on the servers.
      if ((await this.installations.findBySwarm(swarmId)).length > 0) {
        return await this.entries.patch(entry, { checkedAt: new Date() });
      }

      await this.entries.dropServers(swarmId);

      return false;
    }

    await this.cleanUp(swarmId);

    if (!context) {
      if ((await this.cleanups.find(swarmId)).length === 0) await this.entries.delete(swarmId);
      else await this.entries.patch(entry, { checkedAt: new Date() });

      return true;
    }

    const server = entry.servers[0];
    const problem = server ? this.access.entryProblem(context, server) : null;

    if (!server || problem) {
      return await this.entries.patch(entry, {
        state: problem ? 'problem' : 'pending',
        problem,
        error: null,
        checkedAt: new Date(),
      });
    }

    try {
      if (!(await this.syncServer(entry, server, context, token))) return false;

      return await this.entries.patch(entry, { state: 'ready', problem: null, error: null, checkedAt: new Date() });
    } catch (error) {
      if (error instanceof NotYetError) {
        return await this.entries.patch(entry, {
          state: 'pending',
          problem: null,
          error: null,
          checkedAt: new Date(),
        });
      }

      const message = errorMessage(error).slice(0, 500);

      this.logger.warn(`Web entry of swarm ${swarmId}: ${message}`);

      return await this.entries.patch(entry, {
        state: 'problem',
        problem: 'failed',
        error: message,
        checkedAt: new Date(),
      });
    }
  }

  /** The gateways of one entry server. Errors of the server itself are thrown, those of an application are noted. */
  private async syncServer(
    entry: AppStoreWebEntryEntity,
    server: WebEntryServer,
    context: AppStoreSwarmContext,
    token: string,
  ): Promise<boolean> {
    const service = (await this.access.entryService(context, server)) as AppStoreServiceContext;
    const target = await this.containers.target(server.subscriptionId, server.itemId);
    const apps = (await this.installations.findBySwarm(entry.swarmId)).filter(
      (app) => app.status !== 'removing' && hasWebAddress(app),
    );
    const routed = apps.filter((app) => (app.routes ?? []).length > 0);
    const found = await this.gatewayStates(target, entry.swarmId);
    const stale = [...found.keys()].filter((id) => !routed.some((app) => app.id === id));
    // Labels are only a hint, anybody on the server can set them: what counts is what was deployed there.
    const deployed = new Set(
      (stale.length > 0 ? await this.containers.listOwned(server.itemId, APP_STORE_MODULE_KEY) : []).flatMap(
        ({ name, ownerRef }) => (ownerRef && name === webGatewayProject(ownerRef) ? [ownerRef] : []),
      ),
    );

    // Of applications that are gone or have no web address any more, whatever was written down about them.
    for (const ref of stale.filter((id) => deployed.has(id))) {
      const app = await this.installations.findById(ref);

      if (app && app.swarmId !== entry.swarmId) continue;

      if (!(await this.entries.renew(entry, token, LEASE_SECONDS))) return false;

      await this.removeGateway(target, ref);
      await this.installations.updateStatus(ref, { gateways: {} });
      await this.cleanups.add([{ kind: 'network', swarmId: entry.swarmId, installationId: ref }]);
    }

    const problems = new Map<string, string>();
    const attempt = async (app: AppStoreSwarmInstallation, work: () => Promise<void>) => {
      try {
        await work();
      } catch (error) {
        this.logger.warn(`Web addresses of ${app.project} in swarm ${entry.swarmId}: ${errorMessage(error)}`);
        problems.set(app.id, errorMessage(error).slice(0, 500));
      }
    };

    // Of a former entry server. An installation that has no server yet gets one with its first deployment.
    for (const app of apps.filter(({ webServer }) => webServer && webServer.itemId !== server.itemId)) {
      if (!(await this.entries.renew(entry, token, LEASE_SECONDS))) return false;

      await attempt(app, async () => await this.applyNames(app, service, { asAdmin: entry.asAdmin }));
    }

    if (routed.length > 0) {
      const image = await this.ingressImage(server, service);
      let changed = false;
      const gone = new Set<string>();

      for (const app of routed) {
        if (!(await this.entries.renew(entry, token, LEASE_SECONDS))) return false;

        // It may be on its way out since the list was read.
        const current = (await this.installations.findById(app.id)) as AppStoreSwarmInstallation | null;

        if (!current || current.status === 'removing') {
          gone.add(app.id);
          continue;
        }

        await attempt(app, async () => {
          const composeYaml = renderWebGateway({
            image,
            installationId: app.id,
            swarmId: entry.swarmId,
            key: entry.gatewayKey,
            routes: current.routes,
          });
          const hash = createHash('sha256').update(composeYaml).digest('hex');

          if (current.gateways?.[server.itemId] === hash && found.has(app.id)) return;

          changed = true;
          await this.containers.deployOwned(
            target,
            this.planner.owner(app.id),
            { name: webGatewayProject(app.id), composeYaml, env: '' },
            { asAdmin: true },
          );
          // Gateways on other servers are written down as soon as they have to go.
          await this.installations.updateStatus(app.id, { gateways: { [server.itemId]: hash } });
        });
      }

      const states = changed ? await this.gatewayStates(target, entry.swarmId) : found;

      for (const app of routed.filter(({ id }) => !gone.has(id))) {
        const state = states.get(app.id) ?? 'missing';

        if (state !== 'running' && !problems.has(app.id)) {
          problems.set(app.id, `The gateway of the web address does not run (${state})`.slice(0, 500));
        }
      }
    }

    for (const app of apps) {
      const webError = problems.get(app.id) ?? null;

      if (webError !== (app.webError ?? null)) await this.installations.updateStatus(app.id, { webError });
    }

    return true;
  }

  /** The shared ingress of the server, installed when it is not there yet. */
  private async ingressImage(server: WebEntryServer, service: AppStoreServiceContext): Promise<string> {
    const find = async () => await this.installations.findByItemAndName(server.itemId, INGRESS_INSTALLATION_NAME);
    let ingress = await find();

    if (ingress?.status !== 'running' && ingress?.status !== 'degraded') {
      // The queue of the server installs the ingress for its own applications as well.
      if (await this.operations.findRunningByItem(server.itemId)) throw new NotYetError();

      await this.runner.ensureIngress(service, { actorUserId: null, asAdmin: true }, []);
      ingress = await find();
    }

    const image = ingressImage(ingress?.composeYaml ?? null);

    if (!image) throw new Error('The shared web access of the server is not installed');

    return image;
  }

  /** State of every gateway of the swarm on the server, by installation; those that stopped are started. */
  private async gatewayStates(target: Target, swarmId: string): Promise<Map<string, string>> {
    const { code, stdout } = await this.containers.exec(target, gatewayStatesScript(swarmId));

    if (code !== 0) throw new Error('Docker does not answer on the server with the web addresses');

    return parseGatewayStates(stdout ?? '');
  }

  private async removeGateway(target: Target, installationId: string): Promise<void> {
    await this.containers.removeOwned(
      target,
      this.planner.owner(installationId),
      webGatewayProject(installationId),
      {},
      { asAdmin: true },
    );
  }
}

const CLEANUP_ORDER: readonly WebCleanupKind[] = ['gateway', 'records', 'names', 'network'];
const CLEANUP_NAMES: Record<WebCleanupKind, string> = {
  gateway: 'Gateway',
  records: 'DNS records',
  names: 'DNS records or random addresses',
  network: 'Network',
};

export function leftover(
  kind: WebCleanupKind,
  { id, swarmId }: Pick<AppStoreSwarmInstallation, 'id' | 'swarmId'>,
  server: WebEntryServer | null = null,
): WebCleanup {
  return {
    kind,
    swarmId,
    installationId: id,
    subscriptionId: server?.subscriptionId ?? null,
    itemId: server?.itemId ?? null,
  };
}
