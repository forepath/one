import type { ContainerProjectOwners } from '@decabill/container-manager-api';
import { Injectable } from '@nestjs/common';

import { AppStoreApiService } from '../services/app-store-api.service';

/** Tells which projects on a server belong to an application that still exists. */
@Injectable()
export class AppStoreProjectsProvider implements ContainerProjectOwners {
  constructor(private readonly store: AppStoreApiService) {}

  async ownsProject(itemId: string, project: string, refs: readonly string[]): Promise<boolean> {
    return await this.store.ownsProject(itemId, project, refs);
  }
}
