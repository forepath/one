import type { ContainerActor, ContainerProjectOwner, OwnedProjectInput } from '@decabill/container-manager-api';
import { ConflictException, Injectable, Logger } from '@nestjs/common';

import { COMPOSE_DEPLOY_TIMEOUT_MS } from '../../constants/compose-projects.constants';
import { CONTAINER_FOREIGN_EXIT_CODE } from '../../constants/container-manager.constants';
import type { ContainerManagerActionResponseDto } from '../../dto/container-manager.dto';
import type { ContainerComposeProjectEntity } from '../../entities/container-compose-project.entity';
import { ContainerComposeProjectsRepository } from '../../repositories/container-compose-projects.repository';
import type { ComposeGuard, ComposeHostTarget, ComposeLocation } from '../../types/compose-projects.types';
import {
  assertComposeFiles,
  assertProjectName,
  assertProjectOwner,
  composeErrorReason,
  isNameTaken,
  isProjectOwnedBy,
} from '../../utils/compose/compose-project-checks.utils';
import { composeRemoveScript } from '../../utils/compose/compose-project-scripts.utils';
import { managedComposeDirectory } from '../../utils/compose/compose-projects.utils';
import { projectPartlyForeignText } from '../../utils/compose/project-owner-scripts.utils';

import { ContainerProjectHostService } from './container-project-host.service';

/** Compose projects that other add-ons manage. */
@Injectable()
export class ContainerOwnedProjectsService {
  private readonly logger = new Logger(ContainerOwnedProjectsService.name);

  constructor(
    private readonly projectHost: ContainerProjectHostService,
    private readonly composeProjects: ContainerComposeProjectsRepository,
  ) {}

  /**
   * Creates or updates a project another add-on manages (`/opt/compose/<name>`). Refused when a project of that name
   * exists and belongs to someone else (the Container Manager, the host or another owner). One whose owner does not
   * exist any more is replaced with `replaceLeftOver` (its volumes stay), and named as such without it.
   */
  async deployOwned(
    target: ComposeHostTarget,
    owner: ContainerProjectOwner,
    input: OwnedProjectInput,
    actor: ContainerActor = {},
  ): Promise<ContainerManagerActionResponseDto> {
    const checkedOwner = assertProjectOwner(owner);
    const name = assertProjectName(input.name);
    const files = await assertComposeFiles(input);
    const recorded = await this.composeProjects.findByItemAndName(target.itemId, name);
    const { exists, location: found } = await this.projectHost.getState(target, name);
    const foreign = recorded && !isProjectOwnedBy(recorded, checkedOwner) ? recorded : null;
    const leftOver =
      exists || foreign
        ? await this.projectHost.leftOverOwners(target, target.itemId, name, foreign, checkedOwner)
        : [];

    if (foreign && leftOver.length === 0) {
      throw exists
        ? isNameTaken(name)
        : new ConflictException(`A compose project named ${name} is already recorded for this service`);
    }

    if (exists && leftOver.length > 0 && !input.replaceLeftOver) {
      throw new ConflictException(
        `The compose project ${name} on this server is left over from an application that is not installed here any more. Remove it in Containers first, or choose another name.`,
      );
    }

    if (foreign) await this.composeProjects.delete(target.itemId, name);

    const stored = foreign ? null : recorded;
    const existing = exists && leftOver.length === 0 ? found : null;
    const directory = managedComposeDirectory(name);
    const location: ComposeLocation = existing ?? { name, directory, configFiles: [`${directory}/compose.yaml`] };

    if (location.configFiles.length !== 1 || location.directory !== directory) {
      throw new ConflictException(`Compose project ${name} is not in ${directory}`);
    }

    const row = {
      subscriptionItemId: target.itemId,
      name,
      directory,
      managed: true,
      composeYaml: files.composeYaml,
      envFile: files.env || null,
      ownerModule: checkedOwner.module,
      ownerRef: checkedOwner.ref,
      origin: null,
    };
    const guard: ComposeGuard = { owner: checkedOwner, leftOver };

    await this.projectHost.firstDeploy(target, stored, row, guard, async () => {
      await this.projectHost.deploy(target, location, input, files, existing ? 'update' : 'create', guard);
    });
    await this.composeProjects.upsert({ ...row, lastDeployedAt: new Date() });

    return await this.projectHost.done(
      target.subscriptionId,
      target.itemId,
      target.ownerUserId,
      actor,
      existing ? 'update' : 'create',
      name,
    );
  }

  /**
   * Removes an owned project (`down`, volumes optional, directory removed). A project that is already gone from the
   * host only loses its stored row. One of the same name that belongs to somebody else is left alone, with its volumes
   * and its folder: the deployment was refused because of it, or it took the place of the former one.
   */
  async removeOwned(
    target: ComposeHostTarget,
    owner: ContainerProjectOwner,
    name: string,
    options: { volumes?: boolean },
    actor: ContainerActor = {},
  ): Promise<ContainerManagerActionResponseDto> {
    const checkedOwner = assertProjectOwner(owner);
    const projectName = assertProjectName(name);
    const stored = await this.composeProjects.findByItemAndName(target.itemId, projectName);

    if (stored && !isProjectOwnedBy(stored, checkedOwner)) {
      throw new ConflictException(`Compose project ${projectName} is not managed by ${checkedOwner.module}`);
    }

    const { location } = await this.projectHost.getState(target, projectName);

    if (location) {
      const result = await this.projectHost.run(
        target,
        composeRemoveScript(
          location,
          {
            volumes: options.volumes === true,
            removeDirectory: location.directory === managedComposeDirectory(projectName),
          },
          { owner: checkedOwner },
        ),
        COMPOSE_DEPLOY_TIMEOUT_MS,
        'remove the project',
      );

      if (result.code === CONTAINER_FOREIGN_EXIT_CODE) {
        // Some containers belong to it, others do not: removing would hit both, and leaving would forget what runs.
        if (!/foreign:all/.test(result.stderr ?? ''))
          throw new ConflictException(projectPartlyForeignText(projectName));

        this.logger.warn(
          `The compose project ${projectName} on ${target.itemId} does not belong to ${checkedOwner.module} (${checkedOwner.ref}): left alone`,
        );
      } else if (result.code !== 0) {
        throw new ConflictException(composeErrorReason(result.stderr, 'Docker Compose could not remove the project'));
      }
    }

    if (stored) await this.composeProjects.delete(target.itemId, projectName);

    return await this.projectHost.done(
      target.subscriptionId,
      target.itemId,
      target.ownerUserId,
      actor,
      'remove',
      projectName,
    );
  }

  /** The project is on the server, and nobody who owned it exists any more. */
  async isLeftOver(target: ComposeHostTarget, name: string): Promise<boolean> {
    return (await this.projectHost.leftOverOwners(target, target.itemId, assertProjectName(name), null)).length > 0;
  }

  /** Stored projects of one owner on a service. */
  async listOwned(itemId: string, ownerModule: string): Promise<ContainerComposeProjectEntity[]> {
    return await this.composeProjects.listOwnedByItem(itemId, ownerModule);
  }

  /** Database only (subscription teardown: the server goes away). */
  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
    await this.composeProjects.deleteOwned(itemId, ownerModule);
  }
}
