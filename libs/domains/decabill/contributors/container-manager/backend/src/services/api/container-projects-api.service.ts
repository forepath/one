import type {
  ContainerActor,
  ContainerHostTarget,
  ContainerProjectOwner,
  ContainerProjectsApi,
  OwnedProject,
  OwnedProjectInput,
} from '@decabill/container-manager-api';
import { Injectable } from '@nestjs/common';

import { toHostTarget } from '../../utils/compose/compose-project-targets.utils';
import { ContainerOwnedProjectsService } from '../projects/container-owned-projects.service';

/** Compose projects of other add-ons. They check themselves who asks. */
@Injectable()
export class ContainerProjectsApiService implements ContainerProjectsApi {
  constructor(private readonly ownedProjects: ContainerOwnedProjectsService) {}

  async deployOwned(
    target: ContainerHostTarget,
    owner: ContainerProjectOwner,
    input: OwnedProjectInput,
    actor?: ContainerActor,
  ): Promise<void> {
    await this.ownedProjects.deployOwned(toHostTarget(target), owner, input, actor);
  }

  async removeOwned(
    target: ContainerHostTarget,
    owner: ContainerProjectOwner,
    name: string,
    options: { volumes?: boolean },
    actor?: ContainerActor,
  ): Promise<void> {
    await this.ownedProjects.removeOwned(toHostTarget(target), owner, name, options, actor);
  }

  async isLeftOver(target: ContainerHostTarget, name: string): Promise<boolean> {
    return await this.ownedProjects.isLeftOver(toHostTarget(target), name);
  }

  async listOwned(itemId: string, ownerModule: string): Promise<OwnedProject[]> {
    const projects = await this.ownedProjects.listOwned(itemId, ownerModule);

    return projects.map(({ name, ownerRef }) => ({ name, ownerRef }));
  }

  /** Only the records: the server goes away with its containers. */
  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
    await this.ownedProjects.deleteOwnedRows(itemId, ownerModule);
  }
}
