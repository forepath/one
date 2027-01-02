import {
  APPLICATION_STORE_API,
  type ApplicationStoreApi,
  type AppStoreProjectRef,
} from '@decabill/application-store-api';
import { Inject, Injectable, Optional } from '@nestjs/common';

/** Applications that customers installed on a server, when this installation has the Application Store. */
@Injectable()
export class BackupApplicationsService {
  constructor(@Optional() @Inject(APPLICATION_STORE_API) private readonly store?: ApplicationStoreApi) {}

  /** `null` without the Application Store. */
  async findApplications(itemId: string): Promise<readonly AppStoreProjectRef[] | null> {
    return this.store ? await this.store.listProjects(itemId) : null;
  }
}
