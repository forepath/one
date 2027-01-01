import { randomBytes, randomUUID } from 'node:crypto';

import {
  compareSemVer,
  entryEditability,
  satisfiesRange,
  templateTargets,
} from '@forepath/decabill/shared/util-app-store';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { SWARM_VOLUME_QUESTION_CODE } from '../../container-manager/constants/container-swarm-volumes.constants';
import type {
  SwarmStackVolumeChoiceDto,
  SwarmStackVolumeDto,
} from '../../container-manager/dto/container-swarm-volume.dto';
import { ContainerSwarmModuleApi } from '../../container-manager/services/container-swarm-module-api.service';
import {
  APP_STORE_ERROR_CODES,
  APP_STORE_MODULE_KEY,
  type AppOperationKind,
  INGRESS_INSTALLATION_NAME,
} from '../constants/application-store.constants';
import { appStoreMaxInstallationsPerService } from '../constants/application-store.settings';
import type {
  AppInstallationChangeDto,
  AppInstallationCreateDto,
  AppInstallationDto,
  AppInstallationRemoveDto,
  AppInstallationUpdateDto,
  AppOperationDto,
  AppStoreEntryNameReason,
  AppStoreSwarmOverviewDto,
  AppStoreSwarmPreviewDto,
  AppStoreSwarmTargetDto,
  AppStoreWebEntryDto,
  AppStoreWebEntryUpdateDto,
} from '../dto/application-store.dto';
import type { AppInstallationBindings, AppStoreSwarmInstallation } from '../entities/app-store-installation.entity';
import type { AppStoreTemplateVersionEntity } from '../entities/app-store-template-version.entity';
import type { WebEntryServer } from '../entities/app-store-web-entry.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import {
  AppStoreOperationsRepository,
  type AppStoreSwarmOperation,
} from '../repositories/app-store-operations.repository';
import {
  AppStoreSwarmChangesRepository,
  type ClaimedNames,
  hostnamesOf,
  type SwarmChange,
  SwarmChangeConflict,
  type SwarmEntryMove,
} from '../repositories/app-store-swarm-changes.repository';
import { onlySettles, openAnswers, type SwarmOperationProgress } from '../utils/app-store-swarm-operation.utils';

import { AppStoreAccessService, type AppStoreActor, type AppStoreServiceContext } from './app-store-access.service';
import { AppStoreCatalogService, notInstallableText } from './app-store-catalog.service';
import {
  AppStoreInstallationsService,
  assertTarget,
  conflict,
  hostnameTaken,
  sanitizeValues,
} from './app-store-installations.service';
import { AppStorePlannerService, type PlannedInstallation, type SwarmScope } from './app-store-planner.service';
import { AppStoreSwarmAccessService, type AppStoreSwarmContext } from './app-store-swarm-access.service';
import { AppStoreSwarmOperationsService } from './app-store-swarm-operations.service';
import { hasWebAddress, leftover } from './app-store-web-entry.service';

type Volumes = SwarmStackVolumeChoiceDto[] | undefined;

const NAME_REASONS: Record<AppStoreEntryNameReason, string> = {
  name_in_use: 'An application of the new server already uses this name.',
  domain_missing: 'The domain is not available on the new server.',
  no_hostname: 'The new server has no host name.',
  no_address: 'The new server has no public IPv4 address.',
  needs_entry: 'The application needs a server that receives its web address.',
};

/** A name that cannot move to another entry server. */
interface StuckName {
  installationName: string;
  fqdn: string;
  reasonCode: AppStoreEntryNameReason;
  reason: string;
}

/**
 * Applications of a swarm (customer and admin API). Checks requests against the template and the swarm, asks about
 * local data before anything is saved and queues the operation; everything in the swarm happens in the background.
 * Checks come before saving, so two requests at the same time can both pass them: what must exist only once is kept
 * apart by the database, and the second request gets the answer of the check.
 */
@Injectable()
export class AppStoreSwarmInstallationsService {
  constructor(
    private readonly access: AppStoreSwarmAccessService,
    private readonly services: AppStoreAccessService,
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operationRows: AppStoreOperationsRepository,
    private readonly changes: AppStoreSwarmChangesRepository,
    private readonly catalog: AppStoreCatalogService,
    private readonly planner: AppStorePlannerService,
    private readonly runner: AppStoreSwarmOperationsService,
    private readonly common: AppStoreInstallationsService,
    private readonly swarms: ContainerSwarmModuleApi,
  ) {}

  // ---- reading ----

  async targets(
    userId: string,
    template?: { repositoryId: string; app: string; version: string },
  ): Promise<AppStoreSwarmTargetDto[]> {
    const manifest = template
      ? (await this.catalog.requireVersion(template.repositoryId, template.app, template.version)).manifest
      : null;

    return (await this.access.listByUser(userId)).map(({ swarm, blocker, entry }) => ({
      swarmId: swarm.id,
      name: swarm.name,
      state: swarm.state,
      available: !blocker,
      blocker,
      compatible: !manifest || templateTargets(manifest).includes('swarm'),
      webEntry: !!entry?.servers.length,
    }));
  }

  async overview(swarmId: string, actor: AppStoreActor): Promise<AppStoreSwarmOverviewDto> {
    return await this.describe(await this.access.context(swarmId, actor), actor);
  }

  async get(
    swarmId: string,
    installationId: string,
    actor: AppStoreActor,
    options: { reveal?: boolean } = {},
  ): Promise<AppInstallationDto> {
    await this.access.context(swarmId, actor);

    return await this.toDto(await this.require(swarmId, installationId), options);
  }

  async operations(swarmId: string, installationId: string, actor: AppStoreActor): Promise<AppOperationDto[]> {
    await this.access.context(swarmId, actor);
    await this.require(swarmId, installationId);

    return (await this.operationRows.findRecentByInstallation(installationId)).map((operation) =>
      this.common.toOperationDto(operation),
    );
  }

  // ---- changes ----

  async create(swarmId: string, dto: AppInstallationCreateDto, actor: AppStoreActor): Promise<AppInstallationDto> {
    const { context, scope, service, template, repositoryName, name } = await this.newInstallation(swarmId, dto, actor);
    const id = randomUUID();
    const project = this.planner.projectName(name);
    const bindings = await this.planner.buildBindings(template.manifest, dto, service, actor, undefined, 'app', {
      leaseFor: id,
      composeYaml: template.composeYaml,
      swarm: scope,
    });
    const userValues = sanitizeValues(dto.values);
    const release = async () => {
      if (service) await this.planner.releaseLeases(service.item.id, id).catch(() => undefined);
    };

    try {
      const planned = await this.planner.plan({
        installation: { id, name, project, role: 'app' },
        manifest: template.manifest,
        composeYaml: template.composeYaml,
        bindings,
        userValues,
        service,
        swarm: scope,
        owner: this.planner.owner(id),
      });

      await this.assertAnswered(swarmId, { id, project }, planned, dto.volumes, actor);

      const row: Partial<AppStoreSwarmInstallation> = {
        subscriptionId: null,
        subscriptionItemId: null,
        userId: context.swarm.userId,
        repositoryId: dto.repositoryId,
        repositoryName,
        app: dto.app,
        version: template.version,
        appVersion: template.manifest.appVersion,
        name,
        project,
        role: 'app',
        userValues,
        values: planned.values,
        outputs: null,
        bindings,
        routes: [],
        regenerate: [],
      };

      return await this.start({ id, swarmId }, 'install', {}, actor, {
        create: row,
        progress: { volumes: dto.volumes },
        entryGeneration: context.entry?.generation ?? null,
        names: namesAt(service, bindings),
      });
    } catch (error) {
      if (!(await this.installations.findById(id))) await release();

      throw error;
    }
  }

  /** Advanced: the stack without an owner for the editor of the Containers add-on, and the data of the installation. */
  async preview(
    swarmId: string,
    dto: AppInstallationCreateDto,
    actor: AppStoreActor,
  ): Promise<AppStoreSwarmPreviewDto> {
    const { scope, service, template, name } = await this.newInstallation(swarmId, dto, actor);
    const id = randomUUID();
    const bindings = await this.planner.buildBindings(template.manifest, dto, service, actor, undefined, 'app', {
      composeYaml: template.composeYaml,
      swarm: scope,
    });
    const input = {
      manifest: template.manifest,
      composeYaml: template.composeYaml,
      bindings,
      userValues: sanitizeValues(dto.values),
      service,
      swarm: scope,
    };
    const project = this.planner.projectName(name);
    const owner = this.planner.owner(id);
    const installed = await this.planner.plan({ ...input, installation: { id, name, project, role: 'app' }, owner });
    const detached = await this.planner.plan({
      ...input,
      installation: { id, name, project: name, role: 'app' },
      // The same generated secrets in both.
      previous: installed.values,
      owner: null,
    });

    return {
      name,
      project,
      composeYaml: detached.composeYaml,
      env: detached.env,
      origin: `${APP_STORE_MODULE_KEY}:${dto.app}@${template.version}`,
      warnings: previewWarnings(detached.composeYaml, bindings),
      volumes: await this.swarms.previewOwned(
        swarmId,
        owner,
        { name: project, composeYaml: installed.composeYaml, env: installed.env, volumes: dto.volumes ?? [] },
        actor,
      ),
    };
  }

  async change(
    swarmId: string,
    installationId: string,
    dto: AppInstallationChangeDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    const { installation, open, scope, service, entryGeneration } = await this.changeable(
      swarmId,
      installationId,
      actor,
      ['install', 'reconfigure', 'redeploy'],
      ['install', 'reconfigure', 'redeploy', 'update'],
    );
    // An update that waits for its containers goes on with the new settings: they may be what it waits for.
    const updating = open?.kind === 'update' ? open : null;
    const version = updating?.params.targetVersion ?? installation.version;
    const former = updating?.progress.bindings ?? installation.bindings;
    const template = await this.templateOf(installation, version);
    const bindings = await this.planner.buildBindings(
      template.manifest,
      dto,
      service,
      actor,
      { installationId, bindings: former },
      'app',
      { leaseFor: installationId, composeYaml: template.composeYaml, swarm: scope },
    );
    const userValues = { ...installation.userValues, ...sanitizeValues(dto.values) };
    const generated = new Set(template.manifest.env.filter((entry) => entry.generate).map((entry) => entry.key));

    for (const key of Object.keys(userValues)) {
      const entry = template.manifest.env.find((candidate) => candidate.key === key);

      if (!entry || entryEditability(entry) === 'never') delete userValues[key];
    }

    return await this.keepingLeases(installation, service, [former], async () => {
      const planned = await this.planner.plan({
        installation,
        manifest: template.manifest,
        composeYaml: template.composeYaml,
        bindings,
        userValues,
        previous: valuesWith(installation, updating),
        regenerate: (dto.regenerate ?? []).filter((key) => generated.has(key)),
        service,
        swarm: scope,
        owner: this.planner.owner(installationId),
      });
      const volumes = joined(openAnswers(open), dto.volumes);

      await this.assertAnswered(swarmId, installation, planned, volumes, actor);

      if (updating) {
        return await this.start(installation, 'update', updating.params, actor, {
          // The bindings of the version that ran stay with it until the new one runs.
          patch: { userValues, values: planned.values, regenerate: [] },
          progress: { volumes, bindings, steps: updating.progress.steps },
          replaces: updating.id,
          entryGeneration,
          names: namesAt(service, bindings),
        });
      }

      return await this.start(installation, installation.lastDeployedAt ? 'reconfigure' : 'install', {}, actor, {
        patch: { bindings, userValues, values: planned.values, regenerate: [] },
        progress: { volumes },
        replaces: open?.id,
        entryGeneration,
        names: namesAt(service, bindings),
      });
    });
  }

  async update(
    swarmId: string,
    installationId: string,
    dto: AppInstallationUpdateDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    const { installation, scope, service, entryGeneration } = await this.changeable(swarmId, installationId, actor, []);

    if (!installation.lastDeployedAt) {
      throw conflict(APP_STORE_ERROR_CODES.busy, 'The installation failed: retry or remove it');
    }

    const { version } = dto;
    const template = await this.templateOf(installation, version);

    if (!template.installable) {
      throw conflict(APP_STORE_ERROR_CODES.notInstallable, `Version ${version} cannot be installed`);
    }

    assertTarget(template.manifest, 'swarm');

    if (compareSemVer(version, installation.version) <= 0) {
      throw conflict(APP_STORE_ERROR_CODES.updateNotAllowed, 'Only newer versions can be installed as an update');
    }

    if (template.manifest.updates.from && !satisfiesRange(installation.version, template.manifest.updates.from)) {
      throw conflict(
        APP_STORE_ERROR_CODES.updateNotAllowed,
        `Version ${version} cannot be reached from ${installation.version} directly (${template.manifest.updates.from})`,
      );
    }

    const bindings = await this.planner.buildBindings(
      template.manifest,
      {},
      service,
      actor,
      { installationId, bindings: installation.bindings },
      'app',
      { leaseFor: installationId, composeYaml: template.composeYaml, swarm: scope },
    );

    return await this.keepingLeases(installation, service, [], async () => {
      const planned = await this.planner.plan({
        installation,
        manifest: template.manifest,
        composeYaml: template.composeYaml,
        bindings,
        userValues: installation.userValues,
        previous: installation.values,
        service,
        swarm: scope,
        owner: this.planner.owner(installationId),
      });

      await this.assertAnswered(swarmId, installation, planned, dto.volumes, actor);

      return await this.start(installation, 'update', { targetVersion: version }, actor, {
        progress: { volumes: dto.volumes, bindings },
        entryGeneration,
        names: namesAt(service, bindings),
      });
    });
  }

  /** New containers with the same settings; also repeats a failed installation. */
  async redeploy(swarmId: string, installationId: string, actor: AppStoreActor): Promise<AppInstallationDto> {
    const { installation, open } = await this.changeable(swarmId, installationId, actor, [
      'install',
      'reconfigure',
      'redeploy',
    ]);

    return await this.start(installation, installation.lastDeployedAt ? 'redeploy' : 'install', {}, actor, {
      progress: { volumes: openAnswers(open) },
      replaces: open?.id,
    });
  }

  /** Possible without the Application Store on any server: nobody is locked in. */
  async remove(
    swarmId: string,
    installationId: string,
    dto: AppInstallationRemoveDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    await this.access.context(swarmId, actor);

    const installation = await this.require(swarmId, installationId);
    const open = await this.openOperation(installation, ['install', 'reconfigure', 'redeploy', 'update', 'uninstall']);
    const dependent = (await this.installations.findBySwarm(swarmId)).find(
      (other) =>
        other.id !== installationId &&
        Object.values(other.bindings.dependencies ?? {}).some((binding) => binding.installationId === installationId),
    );

    if (dependent) {
      throw conflict(APP_STORE_ERROR_CODES.dependencyInUse, `${dependent.name} uses this application: remove it first`);
    }

    if (dto.deleteData && dto.confirm?.trim() !== installation.name) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: APP_STORE_ERROR_CODES.confirmName,
        message: 'Type the installation name to delete its data',
      });
    }

    // An earlier removal took the stack away and could not delete the data.
    const volumeIds = (await this.operationRows.findRecentByInstallation(installationId))
      .filter(({ kind }) => kind === 'uninstall')
      .flatMap(({ progress }) => progress.volumeIds ?? []);

    return await this.start(installation, 'uninstall', { deleteData: dto.deleteData === true }, actor, {
      progress: { volumeIds: [...new Set(volumeIds)] },
      replaces: open?.id,
    });
  }

  // ---- entry server ----

  /** Chooses the server that receives the web addresses. Names move with it or the change is refused. */
  async setWebEntry(
    swarmId: string,
    dto: AppStoreWebEntryUpdateDto,
    actor: AppStoreActor,
  ): Promise<AppStoreSwarmOverviewDto> {
    const context = await this.access.context(swarmId, actor);

    this.access.assertChangeable(context);

    const former = this.access.entryServer(context);
    const server = this.chosenServer(context, dto.servers[0]);

    if (former?.itemId !== server?.itemId) {
      const all = await this.installations.findBySwarm(swarmId);
      const apps = all.filter((app) => hasWebAddress(app) && app.status !== 'removing');
      const waiting = new Map<string, AppStoreSwarmOperation>();

      for (const app of apps) {
        const open = await this.openOperation(
          app,
          ['install', 'reconfigure', 'redeploy'],
          ['install', 'reconfigure', 'redeploy', 'update'],
        );

        if (open) waiting.set(app.id, open);
      }

      const service = await this.access.entryService(context, server);
      const bindings = await this.movedBindings(context, apps, server, actor);
      // An update has bindings of its own until it is finished.
      const updates = await this.movedBindings(
        context,
        apps.flatMap((app) => {
          const open = waiting.get(app.id);

          return open?.kind === 'update' ? [{ ...app, bindings: open.progress.bindings ?? app.bindings }] : [];
        }),
        server,
        actor,
      );
      const move: SwarmEntryMove = {
        swarmId,
        generation: context.entry?.generation ?? null,
        entry: {
          userId: context.swarm.userId,
          mode: dto.mode,
          servers: server ? [server] : [],
          asAdmin: actor.asAdmin === true,
          gatewayKey: context.entry?.gatewayKey ?? randomBytes(32).toString('hex'),
          follow: all.filter(({ status }) => status !== 'removing').map(({ id }) => id),
        },
        apps: apps.map((app) => {
          const next = bindings.get(app.id) ?? app.bindings;
          const open = waiting.get(app.id);
          const updated = updates.get(app.id);

          return {
            installationId: app.id,
            bindings: next,
            ...(open && updated ? { values: valuesWith(app, open) } : {}),
            names: namesAt(service, next, ...(updated ? [updated] : [])),
            // It may have prepared everything for the server before: it starts again with the new one.
            restart: open
              ? {
                  replaces: open.id,
                  kind: open.kind,
                  params: open.params,
                  // Without what is undefined: the database has no such value.
                  progress: JSON.parse(
                    JSON.stringify({
                      volumes: openAnswers(open),
                      ...(updated ? { bindings: updated, steps: open.progress.steps } : {}),
                    }),
                  ) as SwarmOperationProgress,
                  ...this.requester(actor),
                }
              : null,
          };
        }),
        cleanups: former ? all.map((app) => leftover('gateway', app, former)) : [],
      };

      await this.changes.moveEntry(move).catch(translated);
    }

    this.runner.kick();

    return await this.overview(swarmId, actor);
  }

  private chosenServer(context: AppStoreSwarmContext, itemId: string | undefined): WebEntryServer | null {
    if (!itemId) return null;

    const node = context.swarm.nodes.find((entry) => entry.itemId === itemId);
    const server = { itemId, subscriptionId: node?.subscriptionId ?? '' };
    const problem = node ? this.access.entryProblem(context, server) : 'left_swarm';

    if (problem) {
      throw conflict(
        APP_STORE_ERROR_CODES.swarmEntryInvalid,
        'This server cannot receive the web addresses of the swarm',
        { problem },
      );
    }

    return server;
  }

  /** The same web addresses on another entry server, or 409 with those that cannot go there. */
  private async movedBindings(
    context: AppStoreSwarmContext,
    apps: readonly AppStoreSwarmInstallation[],
    server: WebEntryServer | null,
    actor: AppStoreActor,
  ): Promise<Map<string, AppInstallationBindings>> {
    const service = await this.access.entryService(context, server);
    const taken = new Set(
      (server ? await this.installations.findByItem(server.itemId) : []).flatMap((other) =>
        Object.values(other.bindings.http ?? {}).flatMap(({ enabled, fqdn }) => (enabled ? [fqdn] : [])),
      ),
    );
    const serviceFqdn = service ? await this.services.serviceFqdn(service.item) : null;
    const domains = service ? await this.common.writableDomains(service, actor) : [];
    const moved = new Map<string, AppInstallationBindings>();
    const stuck: StuckName[] = [];

    for (const app of apps) {
      const http: AppInstallationBindings['http'] = {};

      for (const [name, endpoint] of Object.entries(app.bindings.http)) {
        http[name] = endpoint;

        if (!endpoint.enabled) continue;

        const next = service
          ? movedEndpoint(endpoint, { serviceFqdn, domains, address: !!this.services.publicIpv4(service.item) })
          : 'needs_entry';
        const reasonCode = typeof next === 'string' ? next : taken.has(next.fqdn) ? 'name_in_use' : null;

        if (reasonCode) {
          stuck.push({
            installationName: app.name,
            fqdn: endpoint.fqdn,
            reasonCode,
            reason: NAME_REASONS[reasonCode],
          });
        } else {
          http[name] = next as typeof endpoint;
        }
      }

      moved.set(app.id, { ...app.bindings, http });
    }

    if (stuck.length > 0) {
      throw conflict(
        APP_STORE_ERROR_CODES.swarmEntryNames,
        'Some web addresses cannot move to this server: change or remove them first',
        { hostnames: stuck },
      );
    }

    return moved;
  }

  // ---- internals ----

  private async newInstallation(swarmId: string, dto: AppInstallationCreateDto, actor: AppStoreActor) {
    const context = await this.access.context(swarmId, actor);

    this.access.assertChangeable(context);

    const scope = await this.access.scope(context);
    const name = dto.name?.trim() || this.common.freeName(scope.installations);

    if (name === INGRESS_INSTALLATION_NAME) throw new BadRequestException('The name ingress is reserved');

    const template = await this.versionOf(dto.repositoryId, dto.app, dto.version);
    const app = await this.catalog.getApp(dto.repositoryId, dto.app);

    if (!template.installable) {
      throw conflict(APP_STORE_ERROR_CODES.notInstallable, notInstallableText(template));
    }

    if (app.role !== 'app') throw new BadRequestException('The shared ingress is installed by the store itself');

    assertTarget(template.manifest, 'swarm');

    if (scope.installations.some((other) => other.name === name)) {
      throw conflict(
        APP_STORE_ERROR_CODES.nameTaken,
        `An application named ${name} is already installed in this swarm`,
      );
    }

    if (scope.installations.length >= appStoreMaxInstallationsPerService()) {
      throw new BadRequestException(`At most ${appStoreMaxInstallationsPerService()} applications fit in one swarm`);
    }

    const service = await this.access.entryService(context);

    return { context, scope, service, template, repositoryName: app.repositoryName, name };
  }

  private async changeable(
    swarmId: string,
    installationId: string,
    actor: AppStoreActor,
    replaceable: readonly AppOperationKind[],
    settling = replaceable,
  ): Promise<{
    installation: AppStoreSwarmInstallation;
    open: AppStoreSwarmOperation | null;
    scope: SwarmScope;
    service: AppStoreServiceContext | null;
    /** The web entry everything is checked with. */
    entryGeneration: number | null;
  }> {
    const context = await this.access.context(swarmId, actor);
    const installation = await this.require(swarmId, installationId);

    this.access.assertChangeable(context);

    return {
      installation,
      open: await this.openOperation(installation, replaceable, settling),
      scope: await this.access.scope(context),
      service: await this.access.entryService(context),
      entryGeneration: context.entry?.generation ?? null,
    };
  }

  /**
   * The operation the new one takes the place of, or 409 while another change is made: one of `replaceable` that waits
   * for something, or one of `settling` whose containers start.
   */
  private async openOperation(
    installation: AppStoreSwarmInstallation,
    replaceable: readonly AppOperationKind[],
    settling = replaceable,
  ): Promise<AppStoreSwarmOperation | null> {
    const open = (await this.operationRows.findOpenByInstallation(installation.id)) as AppStoreSwarmOperation | null;

    if (!open) return null;

    if (
      !(onlySettles(open) ? settling.includes(open.kind) : open.status === 'waiting' && replaceable.includes(open.kind))
    )
      throw busy();

    return open;
  }

  private requester(actor: AppStoreActor): { actorUserId: string | null; asAdmin: boolean } {
    return { actorUserId: actor.actorUserId ?? actor.userId ?? null, asAdmin: actor.asAdmin === true };
  }

  /** Saves the request and its operation, together or not at all. */
  private async start(
    { id, swarmId }: Pick<AppStoreSwarmInstallation, 'id' | 'swarmId'>,
    kind: AppOperationKind,
    params: AppStoreSwarmOperation['params'],
    actor: AppStoreActor,
    {
      create,
      patch,
      progress = {},
      ...change
    }: Pick<SwarmChange, 'create' | 'patch' | 'replaces' | 'entryGeneration' | 'names'> & {
      progress?: SwarmOperationProgress;
    },
  ): Promise<AppInstallationDto> {
    const status = {
      status:
        kind === 'install' ? ('queued' as const) : kind === 'uninstall' ? ('removing' as const) : ('updating' as const),
      statusCode: null,
      statusMessage: null,
    };

    await this.changes
      .begin({
        ...change,
        swarmId,
        installationId: id,
        ...(create ? { create: { ...create, ...status } } : { patch: { ...patch, ...status } }),
        operation: {
          kind,
          params,
          // Without what is undefined: the database has no such value.
          progress: JSON.parse(JSON.stringify(progress)) as SwarmOperationProgress,
          ...this.requester(actor),
        },
      })
      .catch(translated);
    this.runner.kick();

    return await this.toDto((await this.installations.findById(id)) as AppStoreSwarmInstallation);
  }

  /** Random addresses a refused change took go back. */
  private async keepingLeases<T>(
    installation: AppStoreSwarmInstallation,
    service: AppStoreServiceContext | null,
    used: ReadonlyArray<AppInstallationBindings>,
    work: () => Promise<T>,
  ): Promise<T> {
    const keep = [installation.bindings, ...used].flatMap(({ http }) => Object.values(http).map(({ fqdn }) => fqdn));

    try {
      return await work();
    } catch (error) {
      if (service) await this.planner.releaseLeases(service.item.id, installation.id, keep).catch(() => undefined);

      throw error;
    }
  }

  /** Refuses what the swarm would refuse, and questions about local data that have no answer yet. */
  private async assertAnswered(
    swarmId: string,
    { id, project }: { id: string; project: string },
    planned: PlannedInstallation,
    volumes: Volumes,
    actor: AppStoreActor,
  ): Promise<void> {
    const plan: SwarmStackVolumeDto[] = await this.swarms.previewOwned(
      swarmId,
      this.planner.owner(id),
      { name: project, composeYaml: planned.composeYaml, env: planned.env, volumes: volumes ?? [] },
      actor,
    );

    if (plan.some(({ question }) => question)) {
      throw conflict(
        SWARM_VOLUME_QUESTION_CODE,
        'The application has volumes that need a decision before it can start',
        { volumes: plan },
      );
    }
  }

  private async templateOf(installation: AppStoreSwarmInstallation, version: string) {
    if (!installation.repositoryId) throw new BadRequestException('The template repository was removed');

    return await this.versionOf(installation.repositoryId, installation.app, version);
  }

  /** With the compose file for swarms. */
  private async versionOf(
    repositoryId: string,
    app: string,
    version: string,
  ): Promise<Pick<AppStoreTemplateVersionEntity, 'version' | 'installable' | 'lint' | 'manifest' | 'composeYaml'>> {
    const row = await this.catalog.requireVersion(repositoryId, app, version);

    return {
      version: row.version,
      installable: row.installable,
      lint: row.lint,
      manifest: row.manifest,
      composeYaml: row.composeSwarmYaml ?? row.composeYaml,
    };
  }

  private async require(swarmId: string, installationId: string): Promise<AppStoreSwarmInstallation> {
    const installation = await this.installations.findById(installationId);

    if (installation?.swarmId !== swarmId) throw new NotFoundException('Installation not found');

    return installation as AppStoreSwarmInstallation;
  }

  private async toDto(
    installation: AppStoreSwarmInstallation,
    options: { reveal?: boolean } = {},
  ): Promise<AppInstallationDto> {
    return (await this.common.toDtos([installation], options))[0] as AppInstallationDto;
  }

  private async describe(context: AppStoreSwarmContext, actor: AppStoreActor): Promise<AppStoreSwarmOverviewDto> {
    const { swarm, entry, blocker } = context;
    const rows = await this.installations.findBySwarm(swarm.id);
    const service = await this.access.entryService(context);
    const names = await this.services.serverNames([
      ...swarm.nodes.map(({ itemId }) => itemId),
      ...(entry?.servers ?? []).map(({ itemId }) => itemId),
    ]);
    const neighbours = service ? await this.installations.findByItem(service.item.id) : [];

    return {
      swarm: {
        id: swarm.id,
        name: swarm.name,
        state: swarm.state,
        started: swarm.started,
        sharedNetwork: swarm.sharedNetwork,
      },
      installations: await this.common.toDtos(rows),
      blocker,
      modules: this.access.modules(context),
      webEntry: this.webEntryDto(context, rows, names),
      entryOptions: swarm.nodes.map(({ subscriptionId, itemId, name }) => ({
        subscriptionId,
        itemId,
        name: name ?? names.get(itemId) ?? itemId,
        problem: this.access.entryProblem(context, { subscriptionId, itemId }),
      })),
      serviceFqdn: service ? await this.services.serviceFqdn(service.item) : null,
      serviceHostnameUsedBy:
        [...rows, ...neighbours].find((row) =>
          Object.values(row.bindings.http ?? {}).some(({ enabled, kind }) => enabled && kind === 'service'),
        )?.name ?? null,
      dnsGrants: service ? await this.common.writableDomains(service, actor) : [],
      randomHostnames: !!service && (await this.planner.randomHostnamesAvailable(service)),
      suggestedName: this.common.freeName(rows),
      limits: { maxInstallations: appStoreMaxInstallationsPerService() },
    };
  }

  private webEntryDto(
    context: AppStoreSwarmContext,
    rows: readonly AppStoreSwarmInstallation[],
    names: ReadonlyMap<string, string>,
  ): AppStoreWebEntryDto {
    const { entry, servers } = context;

    return {
      mode: entry?.mode ?? 'single',
      servers: (entry?.servers ?? []).map((server) => {
        // What can be seen now, before the next check of the server.
        const problem = this.access.entryProblem(context, server) ?? (entry?.problem === 'failed' ? 'failed' : null);
        const item = servers.get(server.itemId)?.item;

        return {
          ...server,
          name: names.get(server.itemId) ?? server.itemId,
          publicIpv4: (item && this.services.publicIpv4(item)) || null,
          state: problem ? 'problem' : entry?.state === 'problem' ? 'pending' : (entry?.state ?? 'pending'),
          problem,
          error: problem === 'failed' ? (entry?.error ?? null) : null,
        };
      }),
      hostnames: rows.flatMap((row) =>
        Object.entries(row.bindings.http ?? {}).flatMap(([endpoint, { enabled, kind, fqdn }]) =>
          enabled ? [{ installationId: row.id, installationName: row.name, endpoint, kind, fqdn }] : [],
        ),
      ),
    };
  }
}

/** The endpoint on another entry server, or why it cannot be there. */
function movedEndpoint(
  endpoint: AppInstallationBindings['http'][string],
  place: { serviceFqdn: string | null; domains: ReadonlyArray<{ id: string; root: string }>; address: boolean },
): AppInstallationBindings['http'][string] | AppStoreEntryNameReason {
  if (endpoint.kind === 'service') {
    return place.serviceFqdn ? { ...endpoint, fqdn: place.serviceFqdn } : 'no_hostname';
  }

  if (endpoint.kind === 'custom') return endpoint;

  if (!place.address) return 'no_address';

  if (endpoint.kind === 'random') return endpoint;

  // The longest domain that fits: `shop.example.com` may be a domain of its own beside `example.com`.
  const [domain] = place.domains
    .filter(({ root }) => endpoint.fqdn === root || endpoint.fqdn.endsWith(`.${root}`))
    .sort((a, b) => b.root.length - a.root.length);

  return domain
    ? {
        ...endpoint,
        grantId: domain.id,
        recordName: endpoint.fqdn === domain.root ? '@' : endpoint.fqdn.slice(0, -domain.root.length - 1),
      }
    : 'domain_missing';
}

/** With the secrets an update has generated: its containers may have stored them already. */
function valuesWith(
  { values }: AppStoreSwarmInstallation,
  updating: AppStoreSwarmOperation | null,
): Record<string, string> {
  return { ...values, ...updating?.planned?.values };
}

/** Answers of an operation that is replaced stay, newer ones win. */
function joined(before: Volumes, now: Volumes): Volumes {
  const keys = new Set((now ?? []).map(({ key }) => key));

  return [...(before ?? []).filter(({ key }) => !keys.has(key)), ...(now ?? [])];
}

function previewWarnings(composeYaml: string, bindings: AppInstallationBindings): string[] {
  const warnings: string[] = [];

  if (Object.values(bindings.http).some(({ enabled }) => enabled)) {
    warnings.push(
      'The web address is not set up for your own stacks: publish a port, or install the application from the store.',
    );
  }

  if (/^\s+content:/m.test(composeYaml) && /^configs:/m.test(composeYaml)) {
    warnings.push(
      'The file holds configuration files with their content. Docker refuses them in your own stacks: bring them into the containers another way.',
    );
  }

  if (/no-new-privileges/.test(composeYaml)) {
    warnings.push('Docker ignores "no-new-privileges" in your own stacks. Applications from the store keep it.');
  }

  return warnings;
}

/** Names an application needs for itself on the entry server. */
function namesAt(
  service: AppStoreServiceContext | null,
  ...bindings: readonly AppInstallationBindings[]
): ClaimedNames | null {
  return service ? { itemId: service.item.id, fqdns: [...new Set(bindings.flatMap(hostnamesOf))] } : null;
}

/** Another request was faster: the same answer as if it had been there before. */
function translated(error: unknown): never {
  if (!(error instanceof SwarmChangeConflict)) throw error;

  switch (error.reason) {
    case 'name_taken':
      throw conflict(
        APP_STORE_ERROR_CODES.nameTaken,
        'An application with this name is already installed in this swarm',
      );
    case 'hostname_taken':
      throw hostnameTaken(error.fqdn);
    case 'entry_changed':
      throw conflict(
        APP_STORE_ERROR_CODES.busy,
        'The server for the web addresses of the swarm was changed meanwhile: try again',
      );
    default:
      throw busy();
  }
}

function busy() {
  return conflict(APP_STORE_ERROR_CODES.busy, 'Another change of this application is in progress');
}
