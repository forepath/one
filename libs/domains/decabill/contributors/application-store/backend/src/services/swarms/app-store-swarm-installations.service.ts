import { randomUUID } from 'node:crypto';

import { CONTAINER_MANAGER_API, type ContainerManagerApi } from '@decabill/container-manager-api';
import { compareSemVer, entryEditability, satisfiesRange } from '@forepath/decabill/shared/util-app-store';
import { Inject, BadRequestException, Injectable } from '@nestjs/common';

import { APP_STORE_ERROR_CODES, APP_STORE_MODULE_KEY } from '../../constants/application-store.constants';
import type {
  AppInstallationChangeDto,
  AppInstallationCreateDto,
  AppInstallationRemoveDto,
  AppInstallationUpdateDto,
} from '../../dto/app-installation-requests.dto';
import type { AppInstallationDto } from '../../dto/app-installation.dto';
import type { AppStoreSwarmPreviewDto } from '../../dto/app-store-swarm.dto';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import type { AppStoreActor, AppStoreServiceContext } from '../../types/app-store-access.types';
import type { AppInstallationBindings, AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import { assertTarget, conflict } from '../../utils/app-store-conflicts.utils';
import { sanitizeValues } from '../../utils/app-store-values.utils';
import { openAnswers } from '../../utils/swarms/app-store-swarm-operation.utils';
import { valuesWith, joinedAnswers, previewWarnings, namesAt } from '../../utils/swarms/app-store-swarm-requests.utils';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';

import { AppStoreSwarmAccessService } from './app-store-swarm-access.service';
import { AppStoreSwarmRequestsService } from './app-store-swarm-requests.service';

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
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operationRows: AppStoreOperationsRepository,
    private readonly planner: AppStorePlannerService,
    private readonly leases: AppStoreLeasesService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly requests: AppStoreSwarmRequestsService,
  ) {}

  async create(swarmId: string, dto: AppInstallationCreateDto, actor: AppStoreActor): Promise<AppInstallationDto> {
    const { context, scope, service, template, repositoryName, name } = await this.requests.newInstallation(
      swarmId,
      dto,
      actor,
    );
    const id = randomUUID();
    const project = this.planner.projectName(name);
    const bindings = await this.planner.buildBindings(template.manifest, dto, service, actor, undefined, 'app', {
      leaseFor: id,
      composeYaml: template.composeYaml,
      swarm: scope,
    });
    const userValues = sanitizeValues(dto.values);
    const release = async (): Promise<void> => {
      if (service) await this.leases.releaseLeases(service.item.id, id).catch(() => undefined);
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

      await this.requests.assertAnswered(swarmId, { id, project }, planned, dto.volumes, actor);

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

      return await this.requests.start({ id, swarmId }, 'install', {}, actor, {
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
    const { scope, service, template, name } = await this.requests.newInstallation(swarmId, dto, actor);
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
      volumes: await this.containers.swarms.previewOwned(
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
    const { installation, open, scope, service, entryGeneration } = await this.requests.changeable(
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
    const template = await this.requests.templateOf(installation, version);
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
      const volumes = joinedAnswers(openAnswers(open), dto.volumes);

      await this.requests.assertAnswered(swarmId, installation, planned, volumes, actor);

      if (updating) {
        return await this.requests.start(installation, 'update', updating.params, actor, {
          // The bindings of the version that ran stay with it until the new one runs.
          patch: { userValues, values: planned.values, regenerate: [] },
          progress: { volumes, bindings, steps: updating.progress.steps },
          replaces: updating.id,
          entryGeneration,
          names: namesAt(service, bindings),
        });
      }

      return await this.requests.start(
        installation,
        installation.lastDeployedAt ? 'reconfigure' : 'install',
        {},
        actor,
        {
          patch: { bindings, userValues, values: planned.values, regenerate: [] },
          progress: { volumes },
          replaces: open?.id,
          entryGeneration,
          names: namesAt(service, bindings),
        },
      );
    });
  }

  async update(
    swarmId: string,
    installationId: string,
    dto: AppInstallationUpdateDto,
    actor: AppStoreActor,
  ): Promise<AppInstallationDto> {
    const { installation, scope, service, entryGeneration } = await this.requests.changeable(
      swarmId,
      installationId,
      actor,
      [],
    );

    if (!installation.lastDeployedAt) {
      throw conflict(APP_STORE_ERROR_CODES.busy, 'The installation failed: retry or remove it');
    }

    const { version } = dto;
    const template = await this.requests.templateOf(installation, version);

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

      await this.requests.assertAnswered(swarmId, installation, planned, dto.volumes, actor);

      return await this.requests.start(installation, 'update', { targetVersion: version }, actor, {
        progress: { volumes: dto.volumes, bindings },
        entryGeneration,
        names: namesAt(service, bindings),
      });
    });
  }

  /** New containers with the same settings; also repeats a failed installation. */
  async redeploy(swarmId: string, installationId: string, actor: AppStoreActor): Promise<AppInstallationDto> {
    const { installation, open } = await this.requests.changeable(swarmId, installationId, actor, [
      'install',
      'reconfigure',
      'redeploy',
    ]);

    return await this.requests.start(installation, installation.lastDeployedAt ? 'redeploy' : 'install', {}, actor, {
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

    const installation = await this.requests.require(swarmId, installationId);
    const open = await this.requests.openOperation(installation, [
      'install',
      'reconfigure',
      'redeploy',
      'update',
      'uninstall',
    ]);
    const dependent = (await this.installations.listBySwarm(swarmId)).find(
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
    const volumeIds = (await this.operationRows.listRecentByInstallation(installationId))
      .filter(({ kind }) => kind === 'uninstall')
      .flatMap(({ progress }) => progress.volumeIds ?? []);

    return await this.requests.start(installation, 'uninstall', { deleteData: dto.deleteData === true }, actor, {
      progress: { volumeIds: [...new Set(volumeIds)] },
      replaces: open?.id,
    });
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
      if (service) await this.leases.releaseLeases(service.item.id, installation.id, keep).catch(() => undefined);

      throw error;
    }
  }
}
