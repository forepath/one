import { randomUUID } from 'node:crypto';

import { compareSemVer, entryEditability, satisfiesRange } from '@forepath/decabill/shared/util-app-store';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';

import {
  APP_STORE_ERROR_CODES,
  APP_STORE_MODULE_KEY,
  INGRESS_INSTALLATION_NAME,
} from '../../constants/application-store.constants';
import { APP_STORE_SETTINGS } from '../../constants/application-store.settings';
import type {
  AppInstallationChangeDto,
  AppInstallationCreateDto,
  AppInstallationRemoveDto,
} from '../../dto/app-installation-requests.dto';
import type { AppInstallationDto, AppInstallationPreviewDto } from '../../dto/app-installation.dto';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreWebEntriesRepository } from '../../repositories/app-store-web-entries.repository';
import type { AppStoreActor } from '../../types/app-store-access.types';
import { conflict, assertTarget } from '../../utils/app-store-conflicts.utils';
import { sanitizeValues } from '../../utils/app-store-values.utils';
import { AppStoreAccessService } from '../app-store-access.service';
import { AppStoreInstallationViewsService } from '../app-store-installation-views.service';
import { AppStoreCatalogService } from '../catalog/app-store-catalog.service';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';

import { AppStoreInstallationChecksService } from './app-store-installation-checks.service';
import { AppStoreOperationsService } from './app-store-operations.service';
import { AppStoreServiceQueriesService } from './app-store-service-queries.service';

/**
 * Installations of the Application Store (customer and admin API): validates requests against the template and the
 * service, stores the installation with its resolved values (generated secrets included, encrypted) and queues the
 * operation; the operation runner does the host work. Installations owned by the store are changed only here.
 */
@Injectable()
export class AppStoreInstallationsService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly access: AppStoreAccessService,
    private readonly catalog: AppStoreCatalogService,
    private readonly planner: AppStorePlannerService,
    private readonly leases: AppStoreLeasesService,
    private readonly runner: AppStoreOperationsService,
    private readonly queries: AppStoreServiceQueriesService,
    private readonly checks: AppStoreInstallationChecksService,
    private readonly views: AppStoreInstallationViewsService,
    @Optional() private readonly webEntries?: AppStoreWebEntriesRepository,
  ) {}

  async create(
    subscriptionId: string,
    itemId: string,
    dto: AppInstallationCreateDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const name = dto.name?.trim() || (await this.queries.suggestName(itemId));

    if (name === INGRESS_INSTALLATION_NAME) throw new BadRequestException('The name ingress is reserved');

    const template = await this.catalog.requireVersion(dto.repositoryId, dto.app, dto.version);
    const app = await this.catalog.getApp(dto.repositoryId, dto.app);

    this.checks.assertInstallable(template, app.role, service);

    if (await this.installations.findByItemAndName(itemId, name)) {
      throw conflict(
        APP_STORE_ERROR_CODES.nameTaken,
        `An application named ${name} is already installed on this service`,
      );
    }

    if ((await this.installations.countByItem(itemId)) >= APP_STORE_SETTINGS.values.maxInstallationsPerService) {
      throw new BadRequestException(
        `At most ${APP_STORE_SETTINGS.values.maxInstallationsPerService} applications fit on one service`,
      );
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
        await this.leases.releaseLeases(itemId, id).catch(() => undefined);
        throw error;
      });
    const installation = await this.checks.saved(itemId, id, [], {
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

    return await this.views.toDto(installation, false);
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

    this.checks.assertInstallable(template, app.role, service);

    const bindings = await this.planner.buildBindings(template.manifest, dto, service, actor, undefined, 'app', {
      composeYaml: template.composeYaml,
    });
    const name = dto.name?.trim() || (await this.queries.suggestName(itemId));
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
    const installation = await this.checks.requireIdle(itemId, installationId);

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
        await this.leases.releaseLeases(itemId, installation.id, keepLeases).catch(() => undefined);
        throw error;
      });

    installation.bindings = bindings;
    installation.userValues = userValues;
    installation.values = planned.values;
    installation.regenerate = [];
    installation.status = 'updating';
    await this.checks.saved(itemId, installation.id, keepLeases, installation);
    await this.runner.enqueue(installation, 'reconfigure', {}, this.actorOf(actor));
    this.runner.kick();

    return await this.views.toDto(installation, false);
  }

  async update(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    version: string,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const installation = await this.checks.requireIdle(itemId, installationId);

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
        await this.leases.releaseLeases(itemId, installation.id, keepLeases).catch(() => undefined);
        throw error;
      });

    installation.bindings = bindings;
    installation.status = 'updating';
    await this.checks.saved(itemId, installation.id, keepLeases, installation);
    await this.runner.enqueue(installation, 'update', { targetVersion: version }, this.actorOf(actor));
    this.runner.kick();

    return await this.views.toDto(installation, false);
  }

  async redeploy(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    await this.access.assertService(subscriptionId, itemId, actor);

    const installation = await this.checks.requireIdle(itemId, installationId, { allowFailed: true });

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

    return await this.views.toDto((await this.installations.findById(installation.id)) ?? installation, false);
  }

  async remove(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    dto: AppInstallationRemoveDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    await this.access.assertService(subscriptionId, itemId, actor);

    const installation = await this.checks.requireIdle(itemId, installationId, { allowFailed: true });
    const others = (await this.installations.listByItem(itemId)).filter((other) => other.id !== installation.id);
    const dependent = others.find((other) =>
      Object.values(other.bindings.dependencies ?? {}).some((binding) => binding.installationId === installation.id),
    );

    if (dependent) {
      throw conflict(APP_STORE_ERROR_CODES.dependencyInUse, `${dependent.name} uses this application: remove it first`);
    }

    if (installation.role === 'ingress') {
      const http = others.find((other) => Object.values(other.bindings.http ?? {}).some((entry) => entry.enabled));

      if (http) throw conflict(APP_STORE_ERROR_CODES.dependencyInUse, `${http.name} is published through the ingress`);

      const swarmIds = ((await this.webEntries?.listByServer(itemId)) ?? []).map((entry) => entry.swarmId);
      const swarmApp = (swarmIds.length > 0 ? await this.installations.listBySwarms(swarmIds) : []).find((other) =>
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

    return await this.views.toDto((await this.installations.findById(installation.id)) ?? installation, false);
  }

  private actorOf(actor: AppStoreActor): { actorUserId?: string; asAdmin?: boolean } {
    return { actorUserId: actor.actorUserId ?? actor.userId, asAdmin: actor.asAdmin === true };
  }
}
