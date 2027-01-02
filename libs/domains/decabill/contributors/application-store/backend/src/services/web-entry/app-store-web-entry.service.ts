import { createHash, randomUUID } from 'node:crypto';

import {
  CONTAINER_MANAGER_API,
  type ContainerHostTarget,
  type ContainerManagerApi,
} from '@decabill/container-manager-api';
import { inParallel } from '@forepath/decabill/backend/util-addon-scripts';
import { renderWebGateway, webGatewayProject } from '@forepath/decabill/shared/util-app-store';
import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  LEASE_SECONDS,
  HEARTBEAT_MS,
  CHECK_INTERVAL_MS,
  RETRY_INTERVAL_MS,
  MAX_ROUNDS,
} from '../../constants/app-store-web-entry.constants';
import { APP_STORE_MODULE_KEY, INGRESS_INSTALLATION_NAME } from '../../constants/application-store.constants';
import type { AppStoreWebEntryEntity } from '../../entities/app-store-web-entry.entity';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { AppStoreWebCleanupsRepository } from '../../repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from '../../repositories/app-store-web-entries.repository';
import type { AppStoreServiceContext, AppStoreSwarmContext } from '../../types/app-store-access.types';
import type { AppStoreSwarmInstallation, WebEntryServer } from '../../types/app-store-installation.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { NotYetError } from '../../utils/not-yet-error.utils';
import {
  gatewayStatesScript,
  ingressImage,
  parseGatewayStates,
} from '../../utils/swarms/app-store-swarm-gateway.utils';
import { hasWebAddress } from '../../utils/swarms/app-store-web-cleanups.utils';
import { AppStorePlannerService } from '../planning/app-store-planner.service';
import { AppStoreDeploymentService } from '../servers/app-store-deployment.service';
import { AppStoreSwarmAccessService } from '../swarms/app-store-swarm-access.service';

import { AppStoreWebCleanupsService } from './app-store-web-cleanups.service';
import { AppStoreWebNamesService } from './app-store-web-names.service';

/**
 * Brings the web addresses of a swarm to its entry server: the shared ingress of the server, a gateway beside it for
 * every application, and the DNS records. `sync` compares and repairs, so it can be called at any time. Each application
 * is handled by itself: what goes wrong with one is noted there and keeps none of the others from working.
 */
@Injectable()
export class AppStoreWebEntryService {
  private readonly logger = new Logger(AppStoreWebEntryService.name);

  constructor(
    private readonly entries: AppStoreWebEntriesRepository,
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly cleanups: AppStoreWebCleanupsRepository,
    private readonly access: AppStoreSwarmAccessService,
    private readonly planner: AppStorePlannerService,
    private readonly deployment: AppStoreDeploymentService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly webCleanups: AppStoreWebCleanupsService,
    private readonly webNames: AppStoreWebNamesService,
  ) {}

  /**
   * Job: entries with work to do, the health of those without, and what is left of swarms that are gone. Returns the
   * swarms whose entry server got a problem or has none any more.
   */
  async reconcile(now = Date.now()): Promise<string[]> {
    const changed: string[] = [];
    const open = new Set(await this.cleanups.swarmIds());
    const due: AppStoreWebEntryEntity[] = [];

    for (const entry of await this.entries.listAll()) {
      const age = now - (entry.checkedAt?.getTime() ?? 0);
      const interval = entry.state === 'ready' && !open.has(entry.swarmId) ? CHECK_INTERVAL_MS : RETRY_INTERVAL_MS;

      open.delete(entry.swarmId);

      if (age >= interval || (await this.isBack(entry))) due.push(entry);
    }

    await this.containers.hosts.inBackground(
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
    await this.containers.hosts.inBackground(
      async () =>
        await inParallel(
          [...open],
          (swarmId) => swarmId,
          async (swarmId) => await this.webCleanups.cleanUp(swarmId),
        ),
    );

    return changed;
  }

  /** False: another process works on it. */
  async sync(swarmId: string): Promise<boolean> {
    const token = randomUUID();

    if (!(await this.entries.lease(swarmId, token, LEASE_SECONDS))) {
      if (await this.entries.find(swarmId)) return false;

      // Without an entry nobody puts anything on a server: no lease is needed.
      await this.webCleanups.cleanUp(swarmId);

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

  /** What kept the server from taking the web addresses is over: nobody should wait for the next regular look. */
  private async isBack({ swarmId, servers, state, problem }: AppStoreWebEntryEntity): Promise<boolean> {
    const server = servers[0];

    if (state !== 'problem' || !server || !problem || problem === 'failed') return false;

    const context = await this.access.find(swarmId);

    return !!context && !this.access.entryProblem(context, server);
  }

  /** False: the servers were changed meanwhile, or another process took over. */
  private async syncEntry(entry: AppStoreWebEntryEntity, token: string): Promise<boolean> {
    const { swarmId } = entry;
    const context = await this.access.find(swarmId);

    if (!context && entry.servers.length > 0) {
      // The swarm is gone. Its applications are forgotten elsewhere, and first: they know what they have on the servers.
      if ((await this.installations.listBySwarm(swarmId)).length > 0) {
        return await this.entries.patch(entry, { checkedAt: new Date() });
      }

      await this.entries.dropServers(swarmId);

      return false;
    }

    await this.webCleanups.cleanUp(swarmId);

    if (!context) {
      if ((await this.cleanups.listBySwarm(swarmId)).length === 0) await this.entries.delete(swarmId);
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
    const target = await this.containers.hosts.getTarget(server.subscriptionId, server.itemId);
    const apps = (await this.installations.listBySwarm(entry.swarmId)).filter(
      (app) => app.status !== 'removing' && hasWebAddress(app),
    );
    const routed = apps.filter((app) => (app.routes ?? []).length > 0);
    const found = await this.gatewayStates(target, entry.swarmId);
    const stale = [...found.keys()].filter((id) => !routed.some((app) => app.id === id));
    // Labels are only a hint, anybody on the server can set them: what counts is what was deployed there.
    const deployed = new Set(
      (stale.length > 0 ? await this.containers.projects.listOwned(server.itemId, APP_STORE_MODULE_KEY) : []).flatMap(
        ({ name, ownerRef }) => (ownerRef && name === webGatewayProject(ownerRef) ? [ownerRef] : []),
      ),
    );

    // Of applications that are gone or have no web address any more, whatever was written down about them.
    for (const ref of stale.filter((id) => deployed.has(id))) {
      const app = await this.installations.findById(ref);

      if (app && app.swarmId !== entry.swarmId) continue;

      if (!(await this.entries.renew(entry, token, LEASE_SECONDS))) return false;

      await this.webCleanups.removeGateway(target, ref);
      await this.installations.updateStatus(ref, { gateways: {} });
      await this.cleanups.add([{ kind: 'network', swarmId: entry.swarmId, installationId: ref }]);
    }

    const problems = new Map<string, string>();
    const attempt = async (app: AppStoreSwarmInstallation, work: () => Promise<void>): Promise<void> => {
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

      await attempt(app, async () => await this.webNames.applyNames(app, service, { asAdmin: entry.asAdmin }));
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
          await this.containers.projects.deployOwned(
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
    const find = async (): Promise<
      import('../../types/app-store-installation.types').AppStoreServerInstallation | null
    > => await this.installations.findByItemAndName(server.itemId, INGRESS_INSTALLATION_NAME);
    let ingress = await find();

    if (ingress?.status !== 'running' && ingress?.status !== 'degraded') {
      // The queue of the server installs the ingress for its own applications as well.
      if (await this.operations.findRunningByItem(server.itemId)) throw new NotYetError();

      await this.deployment.ensureIngress(service, { actorUserId: null, asAdmin: true }, []);
      ingress = await find();
    }

    const image = ingressImage(ingress?.composeYaml ?? null);

    if (!image) throw new Error('The shared web access of the server is not installed');

    return image;
  }

  /** State of every gateway of the swarm on the server, by installation; those that stopped are started. */
  private async gatewayStates(target: ContainerHostTarget, swarmId: string): Promise<Map<string, string>> {
    const { code, stdout } = await this.containers.hosts.exec(target, gatewayStatesScript(swarmId));

    if (code !== 0) throw new Error('Docker does not answer on the server with the web addresses');

    return parseGatewayStates(stdout ?? '');
  }
}
