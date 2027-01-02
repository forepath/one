import { CONTAINER_PROJECT_OWNERS, type ContainerProjectOwners } from '@decabill/container-manager-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ApplicationStoreContributorModule } from './application-store.contributor.module';
import { APP_STORE_MODULE_KEY } from './constants/application-store.constants';
import { AppStoreModuleApi } from './services/app-store-module-api.service';

/** Tells which projects on a server belong to an application that still exists. */
@Injectable()
export class AppStoreProjectOwners implements ContainerProjectOwners {
  constructor(private readonly moduleApi: AppStoreModuleApi) {}

  async ownsProject(itemId: string, project: string, refs: readonly string[]): Promise<boolean> {
    return await this.moduleApi.ownsProject(itemId, project, refs);
  }
}

/** What the Application Store tells Containers, until it has a root file of its own. */
export const APPLICATION_STORE_CONTAINERS_AREA = defineDecabillArea({
  key: APP_STORE_MODULE_KEY,
  imports: [ApplicationStoreContributorModule],
  contributes: [CONTAINER_PROJECT_OWNERS(AppStoreProjectOwners)],
});
