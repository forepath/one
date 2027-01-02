import { randomUUID } from 'node:crypto';

import {
  CONTAINER_MANAGER_API,
  type ContainerHostTarget,
  type ContainerManagerApi,
} from '@decabill/container-manager-api';
import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import { NETWORK_MANAGER_API, type NetworkManagerApi } from '@decabill/network-manager-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { portRange } from '@forepath/decabill/shared/util-app-store';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { BillingEmailPublisher } from '../../../email/billing-email.publisher';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import {
  APP_STORE_MODULE_KEY,
  INGRESS_INSTALLATION_NAME,
  type AppOperationKind,
} from '../constants/application-store.constants';
import type { AppStoreInstallationEntity, AppStoreServerInstallation } from '../entities/app-store-installation.entity';
import type { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../repositories/app-store-operations.repository';
import { errorMessage } from '../utils/app-store-errors.utils';
import {
  COMPOSE_AVAILABLE_SCRIPT,
  HOST_ADDRESSES_SCRIPT,
  hostPreparationScript,
  LISTENING_PORTS_SCRIPT,
  logTail,
  networksExistScript,
  oneTimeServices,
  isPortInUse,
  parseListeningPorts,
  parseProjectStatus,
  projectStatusScript,
  updateStepScript,
} from '../utils/app-store-host.utils';
import { PARALLEL_LIMIT, withinTime } from '../utils/background-work.utils';

import { AppStoreAccessService, type AppStoreServiceContext } from './app-store-access.service';
import { AppStoreCatalogService, notInstallableText } from './app-store-catalog.service';
import { AppStoreEventsService } from './app-store-events.service';
import { AppStorePlannerService } from './app-store-planner.service';

const STATUS_WAIT_MS = 90_000;
/** Longest wait while containers still report `starting` (first starts migrate databases or build a project). */
const STARTING_WAIT_MS = 5 * 60_000;
const STATUS_POLL_MS = 5_000;
const STALE_OPERATION_MS = 45 * 60_000;
const HOST_SCRIPT_TIMEOUT_MS = 10 * 60_000;

/** Failure of one step, with a customer-facing message. */
class OperationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OperationError';
  }
}

/** Waiting operations that are looked at in one go. */
const QUEUE_LIMIT = 200;
/** The job does not wait longer for the queue, which goes on by itself: other tenants and swarms come next. */
const QUEUE_WAIT_MS = 5_000;

/**
 * Runs the queued operations of installations, one at a time per service, in the request process right after a
 * change (kick) and from the reconcile job (restart-safe: claims are atomic, stale `running` rows fail after a
 * timeout). Deployments go through the Container Manager's module API (the projects are owned by the store), DNS
 * records through the DNS Manager's and firewall openings through the Network Manager's, when those are active.
 */
@Injectable()
export class AppStoreOperationsService {
  private readonly logger = new Logger(AppStoreOperationsService.name);
  /** Servers this process works on. */
  private readonly working = new Map<string, { tenantId: string; done: Promise<void> }>();

  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly access: AppStoreAccessService,
    private readonly catalog: AppStoreCatalogService,
    private readonly planner: AppStorePlannerService,
    private readonly events: AppStoreEventsService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly auditLog: BillingAuditLogService,
    private readonly publisher: BillingNotificationPublisher,
    @Optional() @Inject(DNS_MANAGER_API) private readonly dnsApi?: DnsManagerApi,
    @Optional() @Inject(NETWORK_MANAGER_API) private readonly networkApi?: NetworkManagerApi,
    @Optional() private readonly emailPublisher?: BillingEmailPublisher,
  ) {}

  async enqueue(
    installation: AppStoreServerInstallation,
    kind: AppOperationKind,
    params: AppStoreOperationEntity['params'],
    actor: { actorUserId?: string; asAdmin?: boolean },
  ): Promise<AppStoreOperationEntity> {
    return await this.operations.create({
      installationId: installation.id,
      subscriptionItemId: installation.subscriptionItemId,
      kind,
      status: 'queued',
      params,
      actorUserId: actor.actorUserId ?? null,
      asAdmin: actor.asAdmin === true,
    });
  }

  /** Starts working through the queue in the background. */
  kick(): void {
    void this.drain().catch((error: unknown) =>
      this.logger.warn(`Application Store queue failed: ${errorMessage(error)}`),
    );
  }

  /** Reconcile job: fails stale operations, then works through the queue. */
  async reconcileTenant(): Promise<void> {
    const stale = await this.operations.failStale(new Date(Date.now() - STALE_OPERATION_MS));

    if (stale > 0) this.logger.warn(`${stale} interrupted Application Store operations marked failed`);

    await withinTime(this.drain(), QUEUE_WAIT_MS);
  }

  /** The queue of the tenant until it is empty: servers beside each other, every one of them one after the other. */
  private async drain(): Promise<void> {
    const tenantId = getRequiredTenantId();
    /** Another process works on them, and goes on with the rest. */
    const elsewhere = new Set<string>();
    const working = () => [...this.working.values()].filter((entry) => entry.tenantId === tenantId);

    for (;;) {
      for (const operation of await this.operations.findQueued(QUEUE_LIMIT)) {
        const server = operation.subscriptionItemId;

        if (working().length >= PARALLEL_LIMIT) break;

        if (this.working.has(server) || elsewhere.has(server)) continue;

        const done = this.take(operation)
          .then((taken) => void (taken || elsewhere.add(server)))
          .catch((error: unknown) => {
            elsewhere.add(server);
            this.logger.warn(`Application Store queue of server ${server} failed: ${errorMessage(error)}`);
          })
          .finally(() => this.working.delete(server));

        this.working.set(server, { tenantId, done });
      }

      const open = working();

      if (open.length === 0) return;

      await Promise.race(open.map(({ done }) => done));
    }
  }

  /** False: another process works on the server or was faster. */
  private async take(operation: AppStoreOperationEntity & { subscriptionItemId: string }): Promise<boolean> {
    if (await this.operations.findRunningByItem(operation.subscriptionItemId)) return false;

    if (!(await this.operations.claim(operation.id))) return false;

    await this.execute(operation);

    return true;
  }

  private async execute(operation: AppStoreOperationEntity): Promise<void> {
    const installation = (await this.installations.findById(
      operation.installationId,
    )) as AppStoreServerInstallation | null;
    const log: string[] = [];

    if (!installation) {
      await this.operations.finish(operation.id, { status: 'failed', error: 'The installation no longer exists' });

      return;
    }

    try {
      if (operation.kind === 'uninstall') {
        await this.uninstall(installation, operation, log);
      } else {
        await this.deploy(installation, operation, log);
      }

      await this.operations.finish(operation.id, { status: 'succeeded', log: logTail(log.join('\n')) });
    } catch (error) {
      const message = errorMessage(error).slice(0, 1500);

      this.logger.warn(`Application Store ${operation.kind} of ${installation.project} failed: ${message}`);
      await this.operations.finish(operation.id, { status: 'failed', error: message, log: logTail(log.join('\n')) });

      const current = (await this.installations.findById(installation.id)) as AppStoreServerInstallation | null;

      if (current) {
        // A failed update stays on the previous version (rolled back) unless nothing ran before.
        const status = current.lastDeployedAt && operation.kind !== 'install' ? 'degraded' : 'failed';

        await this.installations.updateStatus(current.id, { status, statusMessage: message.slice(0, 500) });
        this.events.installation('app_installation.failed', current, {
          operation: operation.kind,
          errorMessage: message,
        });
        await this.sendFailureEmail(current, operation.kind);
      }

      await this.audit(installation, operation, 'warn', message);
    }
  }

  // ---- Deploy (install, update, reconfigure, redeploy) ----

  private async deploy(
    installation: AppStoreServerInstallation,
    operation: AppStoreOperationEntity,
    log: string[],
  ): Promise<void> {
    const targetVersion = operation.params.targetVersion ?? installation.version;
    const updating = operation.kind === 'update' && targetVersion !== installation.version;

    await this.installations.updateStatus(installation.id, {
      status: operation.kind === 'install' ? 'installing' : 'updating',
      statusMessage: null,
    });

    if (!installation.repositoryId) throw new OperationError('The template repository was removed');

    const template = await this.catalog.requireVersion(installation.repositoryId, installation.app, targetVersion);

    if (!template.installable) throw new OperationError(notInstallableText(template));

    const service = await this.access.assertService(installation.subscriptionId, installation.subscriptionItemId, {
      asAdmin: true,
    });
    const target = await this.containers.hosts.getTarget(installation.subscriptionId, installation.subscriptionItemId);
    const manifest = template.manifest;

    await this.requireCompose(target);

    for (const preparation of manifest.requires.host) {
      log.push(`Preparing the host: ${preparation}`);

      const result = await this.containers.hosts.exec(target, hostPreparationScript(preparation), {
        timeoutMs: HOST_SCRIPT_TIMEOUT_MS,
      });

      if (result.code !== 0) throw new OperationError(`Host preparation ${preparation} failed`);
    }

    const usesIngress =
      installation.role === 'app' && Object.values(installation.bindings.http).some((entry) => entry.enabled);

    if (usesIngress) await this.ensureIngress(service, operation, log);

    await this.checkHost(target, installation, log);

    // Plan with the values of the last render (generated secrets stay).
    const planned = await this.planner.plan({
      installation,
      manifest,
      composeYaml: template.composeYaml,
      bindings: installation.bindings,
      userValues: installation.userValues,
      previous: installation.values,
      regenerate: installation.regenerate,
      service,
      owner: this.planner.owner(installation.id),
    });

    if (updating && installation.lastDeployedAt) {
      await this.runSteps(
        target,
        installation,
        manifest.updates.steps.filter((step) => step.phase === 'before'),
        log,
      );
    }

    await this.applyDns(service, installation, operation, log);

    const previous = {
      version: installation.version,
      appVersion: installation.appVersion,
      composeYaml: installation.composeYaml,
      envFile: installation.envFile,
      values: installation.values,
    };
    const owner = this.planner.owner(installation.id);

    try {
      log.push(`Deploying ${installation.project} (${installation.app} ${targetVersion})`);
      await this.containers.projects.deployOwned(
        target,
        owner,
        {
          name: installation.project,
          composeYaml: planned.composeYaml,
          env: planned.env,
          pull: true,
          // The one of a former installation has the ports and the network every application needs.
          ...(installation.role === 'ingress' ? { replaceLeftOver: true } : {}),
        },
        { actorUserId: operation.actorUserId ?? undefined, asAdmin: operation.asAdmin },
      );
    } catch (error) {
      if (updating && previous.composeYaml && previous.envFile !== null) {
        log.push(`Deployment failed, restoring ${previous.version}: ${errorMessage(error)}`);

        await this.containers.projects
          .deployOwned(target, owner, {
            name: installation.project,
            composeYaml: previous.composeYaml,
            env: previous.envFile ?? '',
          })
          .catch((rollbackError: unknown) => log.push(`Restoring failed: ${errorMessage(rollbackError)}`));

        throw new OperationError(`The update failed and ${previous.version} was restored: ${errorMessage(error)}`);
      }

      throw error;
    }

    const fresh = ((await this.installations.findById(installation.id)) ?? installation) as AppStoreServerInstallation;

    fresh.version = template.version;
    fresh.appVersion = manifest.appVersion;
    fresh.values = planned.values;
    fresh.outputs = planned.outputs;
    fresh.composeYaml = planned.composeYaml;
    fresh.envFile = planned.env;
    fresh.regenerate = [];
    fresh.lastDeployedAt = new Date();

    if (updating) {
      fresh.previousVersion = previous.version;
      fresh.previousComposeYaml = previous.composeYaml;
      fresh.previousEnvFile = previous.envFile;
      fresh.previousValues = previous.values;
    }

    await this.installations.save(fresh);

    if (updating) {
      await this.runSteps(
        target,
        fresh,
        manifest.updates.steps.filter((step) => step.phase === 'after'),
        log,
      );
    }

    await this.applyFirewall(service, fresh, log);

    const status = await this.waitForContainers(target, fresh.project, oneTimeServices(fresh.composeYaml));

    await this.installations.updateStatus(fresh.id, {
      status: status.healthy ? 'running' : 'degraded',
      statusMessage: status.healthy ? null : status.message,
      runningCount: status.running,
      containerCount: status.total,
      lastCheckedAt: new Date(),
    });

    if (operation.kind === 'install') {
      this.events.installation('app_installation.installed', fresh, { operation: operation.kind });
    } else {
      this.events.installation('app_installation.updated', fresh, {
        operation: operation.kind,
        ...(updating ? { previousVersion: previous.version } : {}),
      });
    }

    await this.audit(fresh, operation, 'info');
  }

  private async requireCompose(target: ContainerHostTarget): Promise<void> {
    const result = await this.containers.hosts.exec(target, COMPOSE_AVAILABLE_SCRIPT);

    if (result.code !== 0) {
      throw new OperationError('Docker Compose is not available on the server yet (the Containers add-on installs it)');
    }
  }

  /** Port conflicts with other processes, addresses and networks that must exist. */
  private async checkHost(
    target: ContainerHostTarget,
    installation: AppStoreServerInstallation,
    log: string[],
  ): Promise<void> {
    const published = Object.entries(installation.bindings.ports).filter(([, binding]) => binding.mode !== 'private');

    if (published.length > 0) {
      const status = parseProjectStatus(
        (await this.containers.hosts.exec(target, projectStatusScript(installation.project))).stdout ?? '',
      );
      // Ports of the installation itself are in use while it runs: only check them when it is not running.
      const listening =
        status.running > 0
          ? []
          : parseListeningPorts((await this.containers.hosts.exec(target, LISTENING_PORTS_SCRIPT)).stdout ?? '');

      for (const [name, binding] of published) {
        const first = binding.hostPort;

        if (first === null) continue;

        const address = binding.mode === 'localhost' ? '127.0.0.1' : binding.mode === 'address' ? binding.address : '';
        const used = Array.from({ length: binding.count ?? 1 }, (_, index) => first + index).find((port) =>
          isPortInUse(listening, { protocol: binding.protocol, port, address }),
        );

        if (used !== undefined) {
          const choice = address ? 'another port' : 'another port or a single address of the server';

          throw new OperationError(
            `Host port ${used} (${name}) is already in use on the server. ` +
              (installation.lastDeployedAt
                ? `Choose ${choice}`
                : `Remove the application and install it again with ${choice}`),
          );
        }
      }

      const addresses = published
        .filter(([, binding]) => binding.mode === 'address')
        .map(([, binding]) => binding.address);

      if (addresses.length > 0) {
        const own = new Set(
          ((await this.containers.hosts.exec(target, HOST_ADDRESSES_SCRIPT)).stdout ?? '')
            .split('\n')
            .map((line) => line.trim().toLowerCase())
            .filter(Boolean),
        );

        for (const address of addresses) {
          if (!own.has(address.toLowerCase())) throw new OperationError(`The server has no address ${address}`);
        }
      }
    }

    if (installation.bindings.networks.length > 0) {
      const result = await this.containers.hosts.exec(target, networksExistScript(installation.bindings.networks));

      if (result.code !== 0) {
        throw new OperationError(
          `Docker networks not found on the server: ${logTail(result.stdout, 300).replace(/\n/g, ', ')}`,
        );
      }
    }

    log.push('Host checks passed');
  }

  private async runSteps(
    target: ContainerHostTarget,
    installation: AppStoreServerInstallation,
    steps: Array<{ name: string; service: string; command: string[] }>,
    log: string[],
  ): Promise<void> {
    for (const step of steps) {
      log.push(`Update step: ${step.name}`);

      const result = await this.containers.hosts.exec(
        target,
        updateStepScript(installation.project, `/opt/compose/${installation.project}`, step.service, step.command),
        { timeoutMs: HOST_SCRIPT_TIMEOUT_MS },
      );

      log.push(logTail(result.stdout, 1000));

      if (result.code !== 0)
        throw new OperationError(`Update step "${step.name}" failed: ${logTail(result.stderr, 300)}`);
    }
  }

  /** The shared Traefik ingress of the service: installed once, before the first HTTP app. */
  async ensureIngress(
    service: AppStoreServiceContext,
    operation: Pick<AppStoreOperationEntity, 'actorUserId' | 'asAdmin'>,
    log: string[],
  ): Promise<void> {
    const existing = await this.installations.findByItemAndName(service.item.id, INGRESS_INSTALLATION_NAME);

    if (existing?.status === 'running' || existing?.status === 'degraded') return;

    const target = await this.containers.hosts.getTarget(service.subscription.id, service.item.id);
    const listening = parseListeningPorts(
      (await this.containers.hosts.exec(target, LISTENING_PORTS_SCRIPT)).stdout ?? '',
    );

    if (
      !existing &&
      [80, 443].some((port) => isPortInUse(listening, { protocol: 'tcp', port, address: '' })) &&
      !(await this.containers.projects.isLeftOver(target, this.planner.projectName(INGRESS_INSTALLATION_NAME)))
    ) {
      throw new OperationError(
        'Ports 80 and 443 are used by another program on the server (e.g. an integrated stack): the shared ingress cannot start',
      );
    }

    // Official repository first (the catalog lists it first).
    const ingressApp = (await this.catalog.listApps({ includeSystem: true })).find(
      (app) => app.role === 'ingress' && app.latestVersion,
    );

    if (!ingressApp?.latestVersion) throw new OperationError('No ingress template is available in the repositories');

    let ingress = existing;

    if (!ingress) {
      const id = randomUUID();

      ingress = await this.installations.create({
        id,
        subscriptionId: service.subscription.id,
        subscriptionItemId: service.item.id,
        userId: service.ownerUserId,
        repositoryId: ingressApp.repositoryId,
        repositoryName: ingressApp.repositoryName,
        app: ingressApp.name,
        version: ingressApp.latestVersion,
        appVersion:
          ingressApp.versions.find((version) => version.version === ingressApp.latestVersion)?.appVersion ?? '',
        name: INGRESS_INSTALLATION_NAME,
        project: this.planner.projectName(INGRESS_INSTALLATION_NAME),
        role: 'ingress',
        status: 'installing',
        userValues: {},
        values: null,
        outputs: null,
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
        regenerate: [],
      });

      const template = await this.catalog.requireVersion(
        ingressApp.repositoryId,
        ingressApp.name,
        ingressApp.latestVersion,
      );

      ingress.bindings = await this.planner.buildBindings(
        template.manifest,
        {},
        service,
        { asAdmin: true },
        undefined,
        'ingress',
      );
      await this.installations.save(ingress);
    }

    log.push(`Installing the shared ingress (${ingressApp.name} ${ingress.version})`);

    const ingressOperation = await this.operations.create({
      installationId: ingress.id,
      subscriptionItemId: service.item.id,
      kind: 'install',
      status: 'running',
      params: {},
      actorUserId: operation.actorUserId,
      asAdmin: operation.asAdmin,
      startedAt: new Date(),
    });

    try {
      await this.deploy(ingress, ingressOperation, log);
      await this.operations.finish(ingressOperation.id, { status: 'succeeded' });
    } catch (error) {
      await this.operations.finish(ingressOperation.id, {
        status: 'failed',
        error: errorMessage(error).slice(0, 1500),
      });
      await this.installations.updateStatus(ingress.id, {
        status: 'failed',
        statusMessage: errorMessage(error).slice(0, 500),
      });
      throw new OperationError(`The shared ingress could not be installed: ${errorMessage(error)}`);
    }
  }

  /** DNS Manager records of `dns` hostnames (owned by the installation); stale ones are removed first. */
  async applyDns(
    service: AppStoreServiceContext,
    installation: AppStoreInstallationEntity,
    operation: Pick<AppStoreOperationEntity, 'asAdmin'>,
    log: string[],
  ): Promise<void> {
    const wanted = Object.values(installation.bindings.http).filter((entry) => entry.enabled && entry.kind === 'dns');
    const random = Object.values(installation.bindings.http).filter(
      (entry) => entry.enabled && entry.kind === 'random' && entry.fqdn,
    );
    // Random addresses: records in the hostname zone for the leased labels; leases no longer used go back.
    const released = await this.planner.releaseLeases(
      service.item.id,
      installation.id,
      random.map((entry) => entry.fqdn),
    );

    if (released.length > 0) log.push(`Released ${released.join(', ')}`);

    if (random.length > 0) {
      const ip = this.access.publicIpv4(service.item);

      if (!ip) throw new OperationError('The server has no public IPv4 address for DNS records');

      await this.planner.publishLeases(
        service.item.id,
        installation.id,
        random.map((entry) => entry.fqdn),
        ip,
      );
      log.push(`DNS records ${random.map((entry) => entry.fqdn).join(', ')} → ${ip}`);
    }

    if (!this.dnsApi || !service.modules.dnsManager) {
      if (wanted.length > 0) throw new OperationError('DNS names need the DNS add-on on this service');

      return;
    }

    const owner = this.planner.owner(installation.id);
    const existing = await this.dnsApi.listOwnedRecords(service.subscription.id, APP_STORE_MODULE_KEY);
    const mine = existing.filter((row) => row.ownerRef === installation.id);
    const desiredNames = new Set(wanted.map((entry) => entry.fqdn));

    if (mine.some((row) => !desiredNames.has(row.name))) {
      await this.dnsApi.removeOwnedRecords(service.subscription.id, owner);
    }

    const ipv4 = this.access.publicIpv4(service.item);

    if (wanted.length > 0 && !ipv4) throw new OperationError('The server has no public IPv4 address for DNS records');

    for (const entry of wanted) {
      if (!entry.grantId || !entry.recordName) continue;

      log.push(`DNS record ${entry.fqdn} → ${ipv4}`);
      await this.dnsApi.ensureOwnedRecord(
        service.subscription.id,
        service.item.id,
        owner,
        { grantId: entry.grantId, type: 'A', name: entry.recordName === '@' ? '@' : entry.recordName, content: ipv4 },
        operation.asAdmin ? { asAdmin: true } : { userId: service.ownerUserId },
      );
    }
  }

  /** Network Manager openings of public ports (owned rules; replaced on every deployment). */
  private async applyFirewall(
    service: AppStoreServiceContext,
    installation: AppStoreServerInstallation,
    log: string[],
  ): Promise<void> {
    if (!this.networkApi || !service.modules.networkManager) return;

    const target = { subscriptionId: service.subscription.id, itemId: service.item.id };

    if ((await this.networkApi.peekReadiness(target)) !== 'ready') {
      log.push('Network add-on not ready: firewall openings skipped');

      return;
    }

    const owner = this.planner.owner(installation.id);
    const openings = new Map<string, { protocol: 'tcp' | 'udp'; port: string }>();
    const open = (protocol: 'tcp' | 'udp', port: string) => openings.set(`${port}/${protocol}`, { protocol, port });

    for (const binding of Object.values(installation.bindings.ports)) {
      if (binding.mode === 'public' && binding.hostPort !== null) {
        open(binding.protocol ?? 'tcp', portRange(binding.hostPort, binding.count));
      }
    }

    if (installation.role === 'ingress') ['80', '443'].forEach((port) => open('tcp', port));

    try {
      await this.networkApi.applyOwnedChange(target, owner, {
        kind: 'application-store.ports',
        removeRuleRefs: [installation.id],
        addRules: [...openings.values()].map(({ protocol, port }) => ({
          ref: installation.id,
          action: 'allow',
          protocol,
          port,
          family: 'both',
          comment: `Application Store ${installation.name}`.slice(0, 60),
        })),
      });
      log.push(openings.size > 0 ? `Firewall openings: ${[...openings.keys()].join(', ')}` : 'No firewall openings');
    } catch (error) {
      // Docker publishes ports itself; a refused opening is reported, not fatal.
      log.push(`Firewall openings not applied: ${errorMessage(error)}`);
    }
  }

  private async waitForContainers(
    target: ContainerHostTarget,
    project: string,
    oneTime: ReadonlySet<string>,
  ): Promise<{ healthy: boolean; running: number; total: number; message: string }> {
    const startedAt = Date.now();
    let last = { total: 0, running: 0, unhealthy: 0, starting: 0 };

    while (Date.now() - startedAt < (last.starting > 0 ? STARTING_WAIT_MS : STATUS_WAIT_MS)) {
      last = parseProjectStatus(
        (await this.containers.hosts.exec(target, projectStatusScript(project))).stdout ?? '',
        oneTime,
      );

      if (last.total > 0 && last.running === last.total && last.starting === 0 && last.unhealthy === 0) {
        return { healthy: true, running: last.running, total: last.total, message: '' };
      }

      if (last.unhealthy > 0) break;

      await new Promise((resolve) => setTimeout(resolve, STATUS_POLL_MS));
    }

    return {
      healthy: false,
      running: last.running,
      total: last.total,
      message:
        last.unhealthy > 0
          ? `${last.unhealthy} of ${last.total} containers are unhealthy`
          : last.starting > 0
            ? `${last.starting} of ${last.total} containers are still starting`
            : `${last.running} of ${last.total} containers are running`,
    };
  }

  // ---- Uninstall ----

  private async uninstall(
    installation: AppStoreServerInstallation,
    operation: AppStoreOperationEntity,
    log: string[],
  ): Promise<void> {
    await this.installations.updateStatus(installation.id, { status: 'removing', statusMessage: null });

    const owner = this.planner.owner(installation.id);
    const target = await this.containers.hosts.getTarget(installation.subscriptionId, installation.subscriptionItemId);

    log.push(`Removing ${installation.project}${operation.params.deleteData ? ' with its data' : ''}`);
    await this.containers.projects.removeOwned(
      target,
      owner,
      installation.project,
      { volumes: operation.params.deleteData === true },
      { actorUserId: operation.actorUserId ?? undefined, asAdmin: operation.asAdmin },
    );

    if (this.dnsApi) {
      const removed = await this.dnsApi.removeOwnedRecords(installation.subscriptionId, owner).catch(() => 0);

      if (removed > 0) log.push(`${removed} DNS records removed`);
    }

    const releasedLeases = await this.planner
      .releaseLeases(installation.subscriptionItemId, installation.id)
      .catch((error: unknown) => {
        log.push(`Random addresses not released: ${errorMessage(error)}`);

        return [];
      });

    if (releasedLeases.length > 0) log.push(`Released ${releasedLeases.join(', ')}`);

    if (this.networkApi) {
      await this.networkApi
        .removeOwned(
          { subscriptionId: installation.subscriptionId, itemId: installation.subscriptionItemId },
          APP_STORE_MODULE_KEY,
          installation.id,
        )
        .catch((error: unknown) => log.push(`Firewall openings not removed: ${errorMessage(error)}`));
    }

    await this.audit(installation, operation, 'info');
    this.events.installation('app_installation.uninstalled', installation, { operation: 'uninstall' });
    await this.installations.delete(installation.id);
  }

  // ---- Status (collect job) ----

  /** Container status of every settled installation of a service. */
  async refreshStatus(installation: AppStoreServerInstallation): Promise<void> {
    if (!['running', 'degraded', 'stopped'].includes(installation.status)) return;

    const target = await this.containers.hosts.getTarget(installation.subscriptionId, installation.subscriptionItemId);
    const status = parseProjectStatus(
      (await this.containers.hosts.exec(target, projectStatusScript(installation.project))).stdout ?? '',
      oneTimeServices(installation.composeYaml),
    );
    const next =
      status.total === 0 || status.running === 0
        ? 'stopped'
        : status.running === status.total && status.unhealthy === 0
          ? 'running'
          : 'degraded';

    await this.installations.updateStatus(installation.id, {
      status: next,
      statusMessage:
        next === 'running'
          ? null
          : status.unhealthy > 0
            ? `${status.unhealthy} of ${status.total} containers are unhealthy`
            : `${status.running} of ${status.total} containers are running`,
      runningCount: status.running,
      containerCount: status.total,
      lastCheckedAt: new Date(),
    });

    if (next !== installation.status && next !== 'running') {
      this.events.installation('app_installation.failed', installation, {
        operation: 'status',
        errorMessage: `${installation.name} is ${next}`,
      });
    }
  }

  /** Failure email to the owner (best effort; SERVICE routing group). */
  async sendFailureEmail(
    installation: AppStoreInstallationEntity,
    /** What did not complete; `status`: an application that ran has a problem. */
    operation: string,
    swarm: { swarmName?: string; others?: readonly AppStoreInstallationEntity[] } = {},
  ): Promise<void> {
    try {
      const app = installation.repositoryId
        ? await this.catalog.getApp(installation.repositoryId, installation.app).catch(() => null)
        : null;
      const { subscriptionId, subscriptionItemId } = installation;
      const service =
        subscriptionId && subscriptionItemId
          ? await this.access.assertService(subscriptionId, subscriptionItemId, { asAdmin: true }).catch(() => null)
          : null;

      await this.emailPublisher?.publishAppInstallationFailed(installation.userId, {
        appTitle: app?.title.en ?? installation.app,
        installationName: [installation, ...(swarm.others ?? [])].map(({ name }) => name).join(', '),
        serviceName: service
          ? ((await this.access.serviceFqdn(service.item)) ?? service.item.hostname ?? service.item.id)
          : (swarm.swarmName ?? subscriptionItemId ?? ''),
        operation,
        inSwarm: !!installation.swarmId,
      });
    } catch (error) {
      this.logger.warn(`Application Store failure email not sent: ${errorMessage(error)}`);
    }
  }

  async audit(
    installation: AppStoreInstallationEntity,
    operation: AppStoreOperationEntity,
    level: 'info' | 'warn',
    error?: string,
  ): Promise<void> {
    const event = {
      subscriptionId: installation.subscriptionId,
      itemId: installation.subscriptionItemId,
      ...(installation.swarmId ? { swarmId: installation.swarmId } : {}),
      addonKey: APP_STORE_MODULE_KEY,
      moduleKey: APP_STORE_MODULE_KEY,
      action: operation.kind,
      resourceType: 'app_installation',
      resourceId: installation.id,
      status: level === 'info' ? 'succeeded' : 'failed',
    };

    try {
      await this.auditLog.log({
        process: `application_store.installation.${operation.kind}`,
        level,
        message: `Application Store: ${operation.kind} ${installation.app} ${installation.version} as ${installation.name}${error ? ` failed: ${error.slice(0, 300)}` : ''}`,
        userId: installation.userId,
        correlationId: `application-store:${installation.id}`,
        context: { ...event, actorUserId: operation.actorUserId, asAdmin: operation.asAdmin },
      });

      // Failures are announced by `app_installation.failed` (one notification, not two).
      if (level === 'info') this.publisher.publish('addon.action_performed', event, installation.userId);
    } catch (auditError) {
      this.logger.warn(`Application Store audit failed: ${errorMessage(auditError)}`);
    }
  }
}
