import { randomUUID } from 'node:crypto';

import {
  CONTAINER_MANAGER_API,
  type ContainerManagerApi,
  type OwnedStackInfo,
  type SwarmInfo,
} from '@decabill/container-manager-api';
import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import { isOsImageCompatible } from '@forepath/decabill/backend/util-contributor-host';
import {
  compareSemVer,
  entryEditability,
  normalizeText,
  satisfiesRange,
  type TemplateManifest,
  type TemplateTarget,
  templateTargets,
} from '@forepath/decabill/shared/util-app-store';
import { generateNameCandidate } from '@forepath/shared/backend/util-hostnames';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import {
  APP_STORE_ERROR_CODES,
  APP_STORE_MODULE_KEY,
  INGRESS_INSTALLATION_NAME,
} from '../constants/application-store.constants';
import { appStoreMaxInstallationsPerService } from '../constants/application-store.settings';
import type {
  AppInstallationChangeDto,
  AppInstallationCreateDto,
  AppInstallationDto,
  AppInstallationPreviewDto,
  AppInstallationRemoveDto,
  AppOperationDto,
  AppStoreHostOptionsDto,
  AppStoreServiceOverviewDto,
  AppStoreServiceTargetDto,
} from '../dto/application-store.dto';
import type { AppStoreInstallationEntity, AppStoreServerInstallation } from '../entities/app-store-installation.entity';
import type { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import type { AppStoreTemplateVersionEntity } from '../entities/app-store-template-version.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../repositories/app-store-operations.repository';
import {
  AppStoreSwarmChangesRepository,
  SwarmChangeConflict,
} from '../repositories/app-store-swarm-changes.repository';
import { AppStoreWebEntriesRepository } from '../repositories/app-store-web-entries.repository';
import { onlySettles } from '../utils/app-store-swarm-operation.utils';

import { AppStoreAccessService, type AppStoreActor, type AppStoreServiceContext } from './app-store-access.service';
import { AppStoreCatalogService, notInstallableText } from './app-store-catalog.service';
import { AppStoreHostOptionsService } from './app-store-host-options.service';
import { AppStoreOperationsService } from './app-store-operations.service';
import { AppStorePlannerService } from './app-store-planner.service';

const MASK = '••••••••';
const MAX_VALUES = 200;

/** As the check before saving answers it, for the request that came a moment later. */
export function hostnameTaken(fqdn = ''): ConflictException {
  const message = `${fqdn} is already used on this server`;

  return conflict(APP_STORE_ERROR_CODES.invalidValues, message, { issues: [{ key: 'http', message }] });
}

export function conflict(code: string, message: string, details: object = {}): ConflictException {
  return new ConflictException({ statusCode: 409, error: 'Conflict', code, message, ...details });
}

/** The template is made for the place it goes to. */
export function assertTarget(manifest: TemplateManifest, target: TemplateTarget): void {
  if (templateTargets(manifest).includes(target)) return;

  throw conflict(
    APP_STORE_ERROR_CODES.targetUnsupported,
    target === 'swarm'
      ? 'This version of the application cannot run in a swarm'
      : 'This version of the application only runs in a swarm',
  );
}

/** Customer values from a request: string values of known shape only. */
export function sanitizeValues(values: Record<string, unknown> | undefined): Record<string, string> {
  const result: Record<string, string> = {};

  if (!values) return result;

  const entries = Object.entries(values);

  if (entries.length > MAX_VALUES) throw new BadRequestException('Too many values');

  for (const [key, value] of entries) {
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(key)) throw new BadRequestException(`Invalid value key ${key}`);

    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      throw new BadRequestException(`${key} must be a text value`);
    }

    result[key] = String(value);
  }

  return result;
}

/**
 * Installations of the Application Store (customer and admin API): validates requests against the template and the
 * service, stores the installation with its resolved values (generated secrets included, encrypted) and queues the
 * operation; the operation runner does the host work. Installations owned by the store are changed only here.
 */
@Injectable()
export class AppStoreInstallationsService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operationsRepository: AppStoreOperationsRepository,
    private readonly access: AppStoreAccessService,
    private readonly catalog: AppStoreCatalogService,
    private readonly planner: AppStorePlannerService,
    private readonly runner: AppStoreOperationsService,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly hostOptions: AppStoreHostOptionsService,
    private readonly changes: AppStoreSwarmChangesRepository,
    @Optional() @Inject(DNS_MANAGER_API) private readonly dnsApi?: DnsManagerApi,
    @Optional() @Inject(CONTAINER_MANAGER_API) private readonly containers?: ContainerManagerApi,
    @Optional() private readonly webEntries?: AppStoreWebEntriesRepository,
  ) {}

  // ---- Reading ----

  /** Addresses and Docker networks of the service the install form offers (read live from the server). */
  async hostOptionsOf(subscriptionId: string, itemId: string, actor: AppStoreActor): Promise<AppStoreHostOptionsDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const [options, suggestedName] = await Promise.all([this.hostOptions.load(service), this.suggestName(itemId)]);

    return { ...options, suggestedName };
  }

  /**
   * A free installation name like the readable part of generated hostnames (`adjective-noun`). Names are unique per
   * service only, so nothing is reserved: a name taken in the meantime is refused by the install like a typed one.
   */
  async suggestName(itemId: string): Promise<string> {
    return this.freeName(await this.installations.findByItem(itemId));
  }

  freeName(rows: ReadonlyArray<{ name: string }>): string {
    const taken = new Set(rows.map((row) => row.name));

    taken.add(INGRESS_INSTALLATION_NAME);

    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = generateNameCandidate();

      if (!taken.has(candidate)) return candidate;
    }

    const base = generateNameCandidate();
    let counter = 2;

    while (taken.has(`${base}-${counter}`)) counter++;

    return `${base}-${counter}`;
  }

  async overview(subscriptionId: string, itemId: string, actor: AppStoreActor): Promise<AppStoreServiceOverviewDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const rows = await this.installations.findByItem(itemId);
    const serviceUser = rows.find((row) =>
      Object.values(row.bindings.http ?? {}).some((entry) => entry.enabled && entry.kind === 'service'),
    );

    return {
      installations: await this.toDtos(rows),
      modules: {
        dnsManager: service.modules.dnsManager,
        networkManager: service.modules.networkManager,
        interconnect: service.modules.interconnect,
      },
      serviceFqdn: await this.access.serviceFqdn(service.item),
      serviceHostnameUsedBy: serviceUser?.name ?? null,
      dnsGrants: await this.writableDomains(service, actor),
      randomHostnames: await this.planner.randomHostnamesAvailable(service),
      limits: { maxInstallations: appStoreMaxInstallationsPerService() },
    };
  }

  /** Domains an application can get a name in. */
  async writableDomains(
    service: AppStoreServiceContext,
    actor: AppStoreActor,
  ): Promise<AppStoreServiceOverviewDto['dnsGrants']> {
    if (!service.modules.dnsManager || !this.dnsApi) return [];

    const overview = await this.dnsApi
      .overview(service.subscription.id, service.item.id, actor)
      .catch(() => ({ grants: [] }));

    return overview.grants
      .filter((grant) => grant.writable)
      .map((grant) => ({
        id: grant.id,
        root: grant.root,
        zoneKind: grant.zone.kind,
        zoneStatus: grant.zone.status,
      }));
  }

  async get(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    actor: AppStoreActor,
    options: { reveal?: boolean } = {},
  ): Promise<AppInstallationDto> {
    await this.access.assertService(subscriptionId, itemId, actor);

    return await this.toDto(await this.require(itemId, installationId), options.reveal === true);
  }

  async operations(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    actor: AppStoreActor,
  ): Promise<AppOperationDto[]> {
    await this.access.assertService(subscriptionId, itemId, actor);
    await this.require(itemId, installationId);

    return (await this.operationsRepository.findRecentByInstallation(installationId)).map((operation) =>
      this.toOperationDto(operation),
    );
  }

  /** Every installation of the customer (store page). */
  async listForUser(userId: string): Promise<AppInstallationDto[]> {
    return await this.toDtos(await this.installations.findByUser(userId));
  }

  /** Every installation of the tenant (admin page), optionally of one customer. */
  async listAll(filter: { userId?: string } = {}): Promise<AppInstallationDto[]> {
    const rows = filter.userId
      ? await this.installations.findByUser(filter.userId)
      : await this.installations.findAll();

    return await this.toDtos(rows);
  }

  /** Services of the customer the store can install on (store wizard), with template compatibility. */
  async targets(
    userId: string,
    template?: { repositoryId: string; app: string; version: string },
  ): Promise<AppStoreServiceTargetDto[]> {
    const manifest = template
      ? (await this.catalog.requireVersion(template.repositoryId, template.app, template.version)).manifest
      : null;
    const targets: AppStoreServiceTargetDto[] = [];
    const modulesBySubscription = new Map<string, Set<string>>();

    for (const item of await this.subscriptionItemsRepository.findLiveProvisionedWithActiveModule(
      userId,
      APP_STORE_MODULE_KEY,
    )) {
      if (item.suspendedAt) continue;

      let modules = modulesBySubscription.get(item.subscriptionId);

      if (!modules) {
        modules = await this.access.activeModules(item.subscriptionId);
        modulesBySubscription.set(item.subscriptionId, modules);
      }

      const osImage =
        typeof item.configSnapshot?.['osImage'] === 'string' ? (item.configSnapshot['osImage'] as string) : null;

      targets.push({
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        label: item.displayName || (await this.access.serviceFqdn(item)) || item.subscription?.number || item.id,
        osImage,
        compatible:
          !manifest?.compatibleOsImages || !osImage || isOsImageCompatible(osImage, manifest.compatibleOsImages),
        modules: {
          dnsManager: modules.has('dns-manager'),
          networkManager: modules.has('network-manager'),
          interconnect: modules.has('interconnect'),
        },
      });
    }

    return targets;
  }

  // ---- Changes ----

  async create(
    subscriptionId: string,
    itemId: string,
    dto: AppInstallationCreateDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const name = dto.name?.trim() || (await this.suggestName(itemId));

    if (name === INGRESS_INSTALLATION_NAME) throw new BadRequestException('The name ingress is reserved');

    const template = await this.catalog.requireVersion(dto.repositoryId, dto.app, dto.version);
    const app = await this.catalog.getApp(dto.repositoryId, dto.app);

    this.assertInstallable(template, app.role, service);

    if (await this.installations.findByItemAndName(itemId, name)) {
      throw conflict(
        APP_STORE_ERROR_CODES.nameTaken,
        `An application named ${name} is already installed on this service`,
      );
    }

    if ((await this.installations.countByItem(itemId)) >= appStoreMaxInstallationsPerService()) {
      throw new BadRequestException(`At most ${appStoreMaxInstallationsPerService()} applications fit on one service`);
    }

    const id = randomUUID();
    const bindings = await this.planner.buildBindings(template.manifest, dto, service, actor, undefined, 'app', {
      leaseFor: id,
      composeYaml: template.composeYaml,
    });
    const project = this.planner.projectName(name);
    const userValues = sanitizeValues(dto.values);
    // Request-time plan: validates every value and fixes the generated ones (the runner reuses them).
    const planned = await this.planner
      .plan({
        installation: { id, name, project, role: 'app' },
        manifest: template.manifest,
        composeYaml: template.composeYaml,
        bindings,
        userValues,
        service,
        owner: this.planner.owner(id),
      })
      .catch(async (error: unknown) => {
        // Refused: random addresses leased for this request go back.
        await this.planner.releaseLeases(itemId, id).catch(() => undefined);
        throw error;
      });
    const installation = await this.saved(itemId, id, [], {
      id,
      subscriptionId,
      subscriptionItemId: itemId,
      userId: service.ownerUserId,
      repositoryId: dto.repositoryId,
      repositoryName: app.repositoryName,
      app: dto.app,
      version: template.version,
      appVersion: template.manifest.appVersion,
      name,
      project,
      role: 'app',
      status: 'queued',
      userValues,
      values: planned.values,
      outputs: null,
      bindings,
      regenerate: [],
    });

    await this.runner.enqueue(installation, 'install', {}, this.actorOf(actor));
    this.runner.kick();

    return await this.toDto(installation, false);
  }

  /**
   * Advanced mode: renders the installation as a detached project (no owner labels) for the Container Manager's
   * editor. Nothing is stored or deployed here; the result becomes a normal Container Manager project.
   */
  async preview(
    subscriptionId: string,
    itemId: string,
    dto: AppInstallationCreateDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationPreviewDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const template = await this.catalog.requireVersion(dto.repositoryId, dto.app, dto.version);
    const app = await this.catalog.getApp(dto.repositoryId, dto.app);

    this.assertInstallable(template, app.role, service);

    const bindings = await this.planner.buildBindings(template.manifest, dto, service, actor, undefined, 'app', {
      composeYaml: template.composeYaml,
    });
    const name = dto.name?.trim() || (await this.suggestName(itemId));
    const planned = await this.planner.plan({
      installation: { id: randomUUID(), name, project: name, role: 'app' },
      manifest: template.manifest,
      composeYaml: template.composeYaml,
      bindings,
      userValues: sanitizeValues(dto.values),
      service,
      owner: null,
    });
    const warnings: string[] = [];

    if (Object.values(bindings.http).some((entry) => entry.enabled)) {
      warnings.push(
        'HTTP endpoints need the shared ingress: install one application with a hostname from the store first.',
      );
    }

    if (Object.values(bindings.http).some((entry) => entry.enabled && entry.kind === 'dns')) {
      warnings.push('DNS records are not created for detached projects: add them in the DNS add-on.');
    }

    return {
      project: name,
      composeYaml: planned.composeYaml,
      env: planned.env,
      origin: `${APP_STORE_MODULE_KEY}:${dto.app}@${template.version}`,
      warnings,
    };
  }

  /** Settings change (values, ports, hostnames, dependencies, networks, regenerated secrets) → redeploy. */
  async change(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    dto: AppInstallationChangeDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const installation = await this.requireIdle(itemId, installationId);

    if (installation.role !== 'app') throw new BadRequestException('The shared ingress is managed by the store');

    if (!installation.repositoryId) throw new BadRequestException('The template repository was removed');

    const template = await this.catalog.requireVersion(
      installation.repositoryId,
      installation.app,
      installation.version,
    );
    const bindings = await this.planner.buildBindings(
      template.manifest,
      dto,
      service,
      actor,
      { installationId: installation.id, bindings: installation.bindings },
      'app',
      { leaseFor: installation.id, composeYaml: template.composeYaml },
    );
    const keepLeases = Object.values(installation.bindings.http).map((entry) => entry.fqdn);
    const userValues = { ...installation.userValues, ...sanitizeValues(dto.values) };
    const generated = new Set(template.manifest.env.filter((entry) => entry.generate).map((entry) => entry.key));
    const regenerate = (dto.regenerate ?? []).filter((key) => generated.has(key));

    for (const key of Object.keys(userValues)) {
      const entry = template.manifest.env.find((candidate) => candidate.key === key);

      if (!entry || entryEditability(entry) === 'never') delete userValues[key];
    }

    const planned = await this.planner
      .plan({
        installation,
        manifest: template.manifest,
        composeYaml: template.composeYaml,
        bindings,
        userValues,
        previous: installation.values,
        regenerate,
        service,
        owner: this.planner.owner(installation.id),
      })
      .catch(async (error: unknown) => {
        await this.planner.releaseLeases(itemId, installation.id, keepLeases).catch(() => undefined);
        throw error;
      });

    installation.bindings = bindings;
    installation.userValues = userValues;
    installation.values = planned.values;
    installation.regenerate = [];
    installation.status = 'updating';
    await this.saved(itemId, installation.id, keepLeases, installation);
    await this.runner.enqueue(installation, 'reconfigure', {}, this.actorOf(actor));
    this.runner.kick();

    return await this.toDto(installation, false);
  }

  async update(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    version: string,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const installation = await this.requireIdle(itemId, installationId);

    if (!installation.repositoryId) throw new BadRequestException('The template repository was removed');

    const template = await this.catalog.requireVersion(installation.repositoryId, installation.app, version);

    if (!template.installable) {
      throw conflict(APP_STORE_ERROR_CODES.notInstallable, `Version ${version} cannot be installed`);
    }

    assertTarget(template.manifest, 'server');

    if (compareSemVer(version, installation.version) <= 0) {
      throw conflict(APP_STORE_ERROR_CODES.updateNotAllowed, 'Only newer versions can be installed as an update');
    }

    if (template.manifest.updates.from && !satisfiesRange(installation.version, template.manifest.updates.from)) {
      throw conflict(
        APP_STORE_ERROR_CODES.updateNotAllowed,
        `Version ${version} cannot be reached from ${installation.version} directly (${template.manifest.updates.from})`,
      );
    }

    // Validates bindings and values against the new manifest before anything runs.
    const bindings = await this.planner.buildBindings(
      template.manifest,
      {},
      service,
      actor,
      {
        installationId: installation.id,
        bindings: installation.bindings,
      },
      installation.role,
      { leaseFor: installation.id, composeYaml: template.composeYaml },
    );
    const keepLeases = Object.values(installation.bindings.http).map((entry) => entry.fqdn);

    await this.planner
      .plan({
        installation,
        manifest: template.manifest,
        composeYaml: template.composeYaml,
        bindings,
        userValues: installation.userValues,
        previous: installation.values,
        service,
        owner: this.planner.owner(installation.id),
      })
      .catch(async (error: unknown) => {
        await this.planner.releaseLeases(itemId, installation.id, keepLeases).catch(() => undefined);
        throw error;
      });

    installation.bindings = bindings;
    installation.status = 'updating';
    await this.saved(itemId, installation.id, keepLeases, installation);
    await this.runner.enqueue(installation, 'update', { targetVersion: version }, this.actorOf(actor));
    this.runner.kick();

    return await this.toDto(installation, false);
  }

  async redeploy(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    await this.access.assertService(subscriptionId, itemId, actor);

    const installation = await this.requireIdle(itemId, installationId, { allowFailed: true });

    await this.runner.enqueue(
      installation,
      installation.lastDeployedAt ? 'redeploy' : 'install',
      { pull: true },
      this.actorOf(actor),
    );
    await this.installations.updateStatus(installation.id, {
      status: installation.lastDeployedAt ? 'updating' : 'queued',
    });
    this.runner.kick();

    return await this.toDto((await this.installations.findById(installation.id)) ?? installation, false);
  }

  async remove(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    dto: AppInstallationRemoveDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    await this.access.assertService(subscriptionId, itemId, actor);

    const installation = await this.requireIdle(itemId, installationId, { allowFailed: true });
    const others = (await this.installations.findByItem(itemId)).filter((other) => other.id !== installation.id);
    const dependent = others.find((other) =>
      Object.values(other.bindings.dependencies ?? {}).some((binding) => binding.installationId === installation.id),
    );

    if (dependent) {
      throw conflict(APP_STORE_ERROR_CODES.dependencyInUse, `${dependent.name} uses this application: remove it first`);
    }

    if (installation.role === 'ingress') {
      const http = others.find((other) => Object.values(other.bindings.http ?? {}).some((entry) => entry.enabled));

      if (http) throw conflict(APP_STORE_ERROR_CODES.dependencyInUse, `${http.name} is published through the ingress`);

      const swarmIds = ((await this.webEntries?.findByServer(itemId)) ?? []).map((entry) => entry.swarmId);
      const swarmApp = (swarmIds.length > 0 ? await this.installations.findBySwarms(swarmIds) : []).find((other) =>
        Object.values(other.bindings.http ?? {}).some((entry) => entry.enabled),
      );

      if (swarmApp) {
        throw conflict(
          APP_STORE_ERROR_CODES.dependencyInUse,
          `${swarmApp.name} in a swarm is published through the ingress of this server`,
        );
      }
    }

    if (dto.deleteData && dto.confirm?.trim() !== installation.name) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: APP_STORE_ERROR_CODES.confirmName,
        message: 'Type the installation name to delete its data',
      });
    }

    await this.runner.enqueue(installation, 'uninstall', { deleteData: dto.deleteData === true }, this.actorOf(actor));
    await this.installations.updateStatus(installation.id, { status: 'removing' });
    this.runner.kick();

    return await this.toDto((await this.installations.findById(installation.id)) ?? installation, false);
  }

  // ---- Lifecycle ----

  /** Rows of a service (deactivation guard, summary). */
  async countForItem(itemId: string): Promise<number> {
    return await this.installations.countByItem(itemId);
  }

  // ---- Internals ----

  /** Saves the row, unless an application of a swarm took one of its host names on this server meanwhile. */
  private async saved(
    itemId: string,
    installationId: string,
    keepLeases: readonly string[],
    row: Partial<AppStoreInstallationEntity>,
  ): Promise<AppStoreInstallationEntity> {
    try {
      return await this.changes.saveOnServer({ ...row, subscriptionItemId: itemId });
    } catch (error) {
      await this.planner.releaseLeases(itemId, installationId, keepLeases).catch(() => undefined);

      if (error instanceof SwarmChangeConflict) {
        throw error.reason === 'hostname_taken'
          ? hostnameTaken(error.fqdn)
          : conflict(
              APP_STORE_ERROR_CODES.nameTaken,
              'An application with this name is already installed on this service',
            );
      }

      throw error;
    }
  }

  private assertInstallable(
    template: AppStoreTemplateVersionEntity,
    role: 'app' | 'ingress',
    service: AppStoreServiceContext,
  ): void {
    if (!template.installable) throw conflict(APP_STORE_ERROR_CODES.notInstallable, notInstallableText(template));

    if (role !== 'app') throw new BadRequestException('The shared ingress is installed by the store itself');

    assertTarget(template.manifest, 'server');

    const osImage =
      typeof service.item.configSnapshot?.['osImage'] === 'string'
        ? String(service.item.configSnapshot['osImage'])
        : null;

    if (
      template.manifest.compatibleOsImages &&
      osImage &&
      !isOsImageCompatible(osImage, template.manifest.compatibleOsImages)
    ) {
      throw new BadRequestException(`This application does not support the server's operating system (${osImage})`);
    }
  }

  private async require(itemId: string, installationId: string): Promise<AppStoreServerInstallation> {
    const installation = await this.installations.findByItemAndId(itemId, installationId);

    if (!installation) throw new NotFoundException('Installation not found');

    return installation;
  }

  /** The installation, refused while an operation is queued or running. */
  private async requireIdle(
    itemId: string,
    installationId: string,
    options: { allowFailed?: boolean } = {},
  ): Promise<AppStoreServerInstallation> {
    const installation = await this.require(itemId, installationId);

    if (await this.operationsRepository.findOpenByInstallation(installation.id)) {
      throw conflict(APP_STORE_ERROR_CODES.busy, 'Another change of this application is in progress');
    }

    if (installation.status === 'failed' && !options.allowFailed && !installation.lastDeployedAt) {
      throw conflict(APP_STORE_ERROR_CODES.busy, 'The installation failed: retry or remove it');
    }

    return installation;
  }

  private actorOf(actor: AppStoreActor): { actorUserId?: string; asAdmin?: boolean } {
    return { actorUserId: actor.actorUserId ?? actor.userId, asAdmin: actor.asAdmin === true };
  }

  /** Names of servers and swarms are read once for all rows. */
  async toDtos(
    rows: readonly AppStoreInstallationEntity[],
    options: { reveal?: boolean } = {},
  ): Promise<AppInstallationDto[]> {
    const itemIds = rows.flatMap(({ subscriptionItemId }) => (subscriptionItemId ? [subscriptionItemId] : []));
    const swarmIds = [...new Set(rows.flatMap(({ swarmId }) => (swarmId ? [swarmId] : [])))];
    const [serverNames, swarms, stacks] = await Promise.all([
      itemIds.length > 0 ? this.access.serverNames([...new Set(itemIds)]) : new Map<string, string>(),
      swarmIds.length > 0 ? this.containers?.swarms.listByIds(swarmIds) : [],
      swarmIds.length > 0 ? this.containers?.swarms.listOwnedStacks(swarmIds, APP_STORE_MODULE_KEY) : undefined,
    ]);
    const places = { serverNames, swarms: swarms ?? [], stacks: stacks ?? new Map<string, OwnedStackInfo>() };

    return await Promise.all(rows.map((row) => this.describe(row, options.reveal === true, places)));
  }

  private async toDto(row: AppStoreInstallationEntity, reveal: boolean): Promise<AppInstallationDto> {
    return (await this.toDtos([row], { reveal }))[0] as AppInstallationDto;
  }

  private async describe(
    row: AppStoreInstallationEntity,
    reveal: boolean,
    places: {
      serverNames: ReadonlyMap<string, string>;
      swarms: readonly SwarmInfo[];
      stacks: ReadonlyMap<string, OwnedStackInfo>;
    },
  ): Promise<AppInstallationDto> {
    const target: TemplateTarget = row.swarmId ? 'swarm' : 'server';
    const stack = places.stacks.get(row.id);
    let title = null;
    let updateAvailable: string | null = null;
    let manifest: TemplateManifest | null = null;

    if (row.repositoryId) {
      try {
        const app = await this.catalog.getApp(row.repositoryId, row.app);

        title = app.title;

        const newer = app.versions.find(
          (version) =>
            version.installable &&
            (version.targets ?? ['server']).includes(target) &&
            compareSemVer(version.version, row.version) > 0 &&
            version.channel === 'stable',
        );

        updateAvailable = newer?.version ?? null;
        manifest = (await this.catalog.requireVersion(row.repositoryId, row.app, row.version)).manifest;
      } catch {
        // Repository or version gone: the installation stays visible.
      }
    }

    const visibleKeys = new Set(
      (manifest?.env ?? [])
        .filter((entry) => entryEditability(entry) !== 'never' || entry.generate)
        .map((entry) => entry.key),
    );
    const secrets = new Set((manifest?.env ?? []).filter((entry) => entry.secret).map((entry) => entry.key));
    const values: Record<string, string> = {};

    for (const [key, value] of Object.entries(row.values ?? row.userValues ?? {})) {
      if (manifest && !visibleKeys.has(key)) continue;

      values[key] = secrets.has(key) && !reveal && value ? MASK : value;
    }

    const pending = await this.operationsRepository.findOpenByInstallation(row.id);

    return {
      id: row.id,
      subscriptionId: row.subscriptionId,
      itemId: row.subscriptionItemId,
      serverName: places.serverNames.get(row.subscriptionItemId ?? '') ?? null,
      target,
      swarm: row.swarmId
        ? {
            id: row.swarmId,
            name: places.swarms.find(({ id }) => id === row.swarmId)?.name ?? null,
            stackId: stack?.id ?? null,
            openVolumes: stack?.openVolumes ?? 0,
            uncheckedServers: stack?.uncheckedServers ?? [],
          }
        : null,
      repositoryId: row.repositoryId,
      repositoryName: row.repositoryName,
      app: row.app,
      title: title ?? normalizeText(row.app) ?? null,
      version: row.version,
      appVersion: row.appVersion,
      name: row.name,
      project: row.project,
      role: row.role,
      status: row.status,
      statusMessage: row.statusMessage,
      statusCode: row.statusCode ?? null,
      takedownReason: row.takedownReason,
      updateAvailable,
      runningCount: row.runningCount,
      containerCount: row.containerCount,
      bindings: row.bindings,
      values,
      // An unset JSON column reads as `{}` (encrypted transformer): not an array before the first deployment.
      outputs: (Array.isArray(row.outputs) ? row.outputs : []).map((output) => ({
        ...output,
        value: output.secret && !reveal && output.value ? MASK : output.value,
      })),
      pendingOperation: pending
        ? {
            id: pending.id,
            kind: pending.kind,
            status: pending.status,
            ...(row.swarmId ? { settling: onlySettles(pending) } : {}),
          }
        : null,
      lastDeployedAt: row.lastDeployedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  toOperationDto(operation: AppStoreOperationEntity): AppOperationDto {
    return {
      id: operation.id,
      kind: operation.kind,
      status: operation.status,
      params: operation.params as Record<string, unknown>,
      error: operation.error,
      errorCode: operation.errorCode ?? null,
      log: operation.log,
      queuedAt: operation.queuedAt.toISOString(),
      startedAt: operation.startedAt?.toISOString() ?? null,
      finishedAt: operation.finishedAt?.toISOString() ?? null,
    };
  }
}
