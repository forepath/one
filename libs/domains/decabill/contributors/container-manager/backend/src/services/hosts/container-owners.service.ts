import { CONTAINER_PROJECT_OWNERS, type ContainerProjectOwner } from '@decabill/container-manager-api';
import { ADDON_MODULES, type AddonModulesApi } from '@forepath/decabill/backend/util-contributor-host';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ContainerManagerComposeProjectDto, ContainerManagerOwnerDto } from '../../dto/container-manager.dto';
import type { ContainerComposeProjectEntity } from '../../entities/container-compose-project.entity';
import { projectOwnersOf } from '../../utils/docker/docker-owners.utils';

/** Which other add-ons manage projects on a server, and which of these projects are left over. */
@Injectable()
export class ContainerOwnersService {
  private readonly logger = new Logger(ContainerOwnersService.name);

  constructor(
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    private readonly registrations: Registrations,
  ) {}

  /** Owner of a resource another add-on manages (display label from the module registry). */
  ownerOf(module: string): ContainerManagerOwnerDto {
    return { module, label: this.addonModules.get(module)?.displayName ?? module };
  }

  /** All owners of a project are of one add-on, and it does not know any of them on this server. In doubt: no. */
  async areLeftOver(itemId: string, project: string, owners: readonly ContainerProjectOwner[]): Promise<boolean> {
    const module = owners[0]?.module ?? '';
    const known = this.registrations
      .contributions(CONTAINER_PROJECT_OWNERS)
      .find(({ registration }) => registration.key === module)?.value;

    if (!known || owners.some((owner) => owner.module !== module)) return false;

    try {
      return !(await known.ownsProject(
        itemId,
        project,
        owners.map(({ ref }) => ref),
      ));
    } catch (error: unknown) {
      this.logger.warn(`Owners of ${project} not looked up: ${error instanceof Error ? error.message : String(error)}`);

      return false;
    }
  }

  async markLeftOver(
    itemId: string,
    projects: readonly ContainerManagerComposeProjectDto[],
    raw: string,
    owned: readonly ContainerComposeProjectEntity[],
  ): Promise<void> {
    if (!projects.some((project) => project.owner)) return;

    const owners = projectOwnersOf(raw);

    for (const { name, owner } of projects) {
      const running = owners.get(name);

      if (!owner || !running) continue;

      const stored = owned.find((project) => project.name === name);
      const recorded =
        stored?.ownerModule && stored.ownerRef ? [{ module: stored.ownerModule, ref: stored.ownerRef }] : [];

      if (await this.areLeftOver(itemId, name, [...running, ...recorded])) owner.leftOver = true;
    }
  }
}
