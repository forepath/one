import {
  CONTAINER_MANAGER_API,
  type ContainerManagerApi,
  SWARM_VOLUME_QUESTION_CODE,
  type SwarmStackVolume,
} from '@decabill/container-manager-api';
import { Inject, BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { APP_STORE_ERROR_CODES, INGRESS_INSTALLATION_NAME } from '../../constants/application-store.constants';
import { APP_STORE_SETTINGS } from '../../constants/application-store.settings';
import type { AppInstallationCreateDto } from '../../dto/app-installation-requests.dto';
import type { AppInstallationDto } from '../../dto/app-installation.dto';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { AppStoreSwarmChangesRepository } from '../../repositories/app-store-swarm-changes.repository';
import type { AppStoreActor, AppStoreServiceContext } from '../../types/app-store-access.types';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import type { PlannedInstallation, SwarmScope } from '../../types/app-store-planning.types';
import type { SwarmChange } from '../../types/app-store-swarm-changes.types';
import type { AppStoreSwarmOperation, SwarmOperationProgress } from '../../types/app-store-swarm-operation.types';
import type {
  AppVolumeAnswers,
  InstallableVersion,
  NewSwarmInstallation,
} from '../../types/app-store-swarm-requests.types';
import type { AppOperationKind } from '../../types/application-store.types';
import { notInstallableText } from '../../utils/app-store-catalog.utils';
import { assertTarget, conflict, busy, refusedChange } from '../../utils/app-store-conflicts.utils';
import { freeName } from '../../utils/app-store-names.utils';
import { onlySettles } from '../../utils/swarms/app-store-swarm-operation.utils';
import { AppStoreInstallationViewsService } from '../app-store-installation-views.service';
import { AppStoreCatalogService } from '../catalog/app-store-catalog.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';
import { AppStoreSwarmOperationsService } from '../swarm-operations/app-store-swarm-operations.service';

import { AppStoreSwarmAccessService } from './app-store-swarm-access.service';

/** The steps that all requests for applications in a swarm share. */
@Injectable()
export class AppStoreSwarmRequestsService {
  constructor(
    private readonly access: AppStoreSwarmAccessService,
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operationRows: AppStoreOperationsRepository,
    private readonly changes: AppStoreSwarmChangesRepository,
    private readonly catalog: AppStoreCatalogService,
    private readonly planner: AppStorePlannerService,
    private readonly runner: AppStoreSwarmOperationsService,
    private readonly views: AppStoreInstallationViewsService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
  ) {}

  async newInstallation(
    swarmId: string,
    dto: AppInstallationCreateDto,
    actor: AppStoreActor,
  ): Promise<NewSwarmInstallation> {
    const context = await this.access.context(swarmId, actor);

    this.access.assertChangeable(context);

    const scope = await this.access.scope(context);
    const name = dto.name?.trim() || freeName(scope.installations);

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

    if (scope.installations.length >= APP_STORE_SETTINGS.values.maxInstallationsPerService) {
      throw new BadRequestException(
        `At most ${APP_STORE_SETTINGS.values.maxInstallationsPerService} applications fit in one swarm`,
      );
    }

    const service = await this.access.entryService(context);

    return { context, scope, service, template, repositoryName: app.repositoryName, name };
  }

  async changeable(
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
  async openOperation(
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

  requester(actor: AppStoreActor): { actorUserId: string | null; asAdmin: boolean } {
    return { actorUserId: actor.actorUserId ?? actor.userId ?? null, asAdmin: actor.asAdmin === true };
  }

  /** Saves the request and its operation, together or not at all. */
  async start(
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
      .catch(refusedChange);
    this.runner.kick();

    return await this.toDto((await this.installations.findById(id)) as AppStoreSwarmInstallation);
  }

  /** Refuses what the swarm would refuse, and questions about local data that have no answer yet. */
  async assertAnswered(
    swarmId: string,
    { id, project }: { id: string; project: string },
    planned: PlannedInstallation,
    volumes: AppVolumeAnswers,
    actor: AppStoreActor,
  ): Promise<void> {
    const plan: SwarmStackVolume[] = await this.containers.swarms.previewOwned(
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

  async templateOf(installation: AppStoreSwarmInstallation, version: string): Promise<InstallableVersion> {
    if (!installation.repositoryId) throw new BadRequestException('The template repository was removed');

    return await this.versionOf(installation.repositoryId, installation.app, version);
  }

  async require(swarmId: string, installationId: string): Promise<AppStoreSwarmInstallation> {
    const installation = await this.installations.findById(installationId);

    if (installation?.swarmId !== swarmId) throw new NotFoundException('Installation not found');

    return installation as AppStoreSwarmInstallation;
  }

  async toDto(
    installation: AppStoreSwarmInstallation,
    options: { reveal?: boolean } = {},
  ): Promise<AppInstallationDto> {
    return (await this.views.toDtos([installation], options))[0] as AppInstallationDto;
  }

  /** With the compose file for swarms. */
  private async versionOf(repositoryId: string, app: string, version: string): Promise<InstallableVersion> {
    const row = await this.catalog.requireVersion(repositoryId, app, version);

    return {
      version: row.version,
      installable: row.installable,
      lint: row.lint,
      manifest: row.manifest,
      composeYaml: row.composeSwarmYaml ?? row.composeYaml,
    };
  }
}
