import { isOsImageCompatible } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { APP_STORE_ERROR_CODES } from '../../constants/application-store.constants';
import type { AppStoreInstallationEntity } from '../../entities/app-store-installation.entity';
import type { AppStoreTemplateVersionEntity } from '../../entities/app-store-template-version.entity';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { AppStoreSwarmChangesRepository } from '../../repositories/app-store-swarm-changes.repository';
import type { AppStoreServiceContext } from '../../types/app-store-access.types';
import type { AppStoreServerInstallation } from '../../types/app-store-installation.types';
import { notInstallableText } from '../../utils/app-store-catalog.utils';
import { conflict, hostnameTaken, assertTarget } from '../../utils/app-store-conflicts.utils';
import { SwarmChangeConflict } from '../../utils/swarms/swarm-change-conflict.utils';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';

/** Refuses requests for applications on a server that cannot be met. */
@Injectable()
export class AppStoreInstallationChecksService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operationsRepository: AppStoreOperationsRepository,
    private readonly leases: AppStoreLeasesService,
    private readonly changes: AppStoreSwarmChangesRepository,
  ) {}

  /** Saves the row, unless an application of a swarm took one of its host names on this server meanwhile. */
  async saved(
    itemId: string,
    installationId: string,
    keepLeases: readonly string[],
    row: Partial<AppStoreInstallationEntity>,
  ): Promise<AppStoreServerInstallation> {
    try {
      return (await this.changes.saveOnServer({
        ...row,
        subscriptionItemId: itemId,
      })) as AppStoreServerInstallation;
    } catch (error) {
      await this.leases.releaseLeases(itemId, installationId, keepLeases).catch(() => undefined);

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

  assertInstallable(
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

  async require(itemId: string, installationId: string): Promise<AppStoreServerInstallation> {
    const installation = await this.installations.findByItemAndId(itemId, installationId);

    if (!installation) throw new NotFoundException('Installation not found');

    return installation;
  }

  /** The installation, refused while an operation is queued or running. */
  async requireIdle(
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
}
