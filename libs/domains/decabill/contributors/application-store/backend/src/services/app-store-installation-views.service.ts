import {
  CONTAINER_MANAGER_API,
  type ContainerManagerApi,
  type OwnedStackInfo,
  type SwarmInfo,
} from '@decabill/container-manager-api';
import {
  compareSemVer,
  entryEditability,
  normalizeText,
  type TemplateManifest,
  type TemplateTarget,
} from '@forepath/decabill/shared/util-app-store';
import { Inject, Injectable, Optional } from '@nestjs/common';

import { APP_STORE_MODULE_KEY, SECRET_MASK } from '../constants/application-store.constants';
import type { AppInstallationDto } from '../dto/app-installation.dto';
import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import { AppStoreOperationsRepository } from '../repositories/app-store-operations.repository';
import { onlySettles } from '../utils/swarms/app-store-swarm-operation.utils';

import { AppStoreAccessService } from './app-store-access.service';
import { AppStoreCatalogService } from './catalog/app-store-catalog.service';

/** Installations as the API answers them, on servers and in swarms. Secrets are masked unless they are revealed. */
@Injectable()
export class AppStoreInstallationViewsService {
  constructor(
    private readonly operationsRepository: AppStoreOperationsRepository,
    private readonly access: AppStoreAccessService,
    private readonly catalog: AppStoreCatalogService,
    @Optional() @Inject(CONTAINER_MANAGER_API) private readonly containers?: ContainerManagerApi,
  ) {}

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

  async toDto(row: AppStoreInstallationEntity, reveal: boolean): Promise<AppInstallationDto> {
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

      values[key] = secrets.has(key) && !reveal && value ? SECRET_MASK : value;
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
        value: output.secret && !reveal && output.value ? SECRET_MASK : output.value,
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
}
