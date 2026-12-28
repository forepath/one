import { Injectable } from '@nestjs/common';

import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';

export interface AppStoreProjectRef {
  installationId: string;
  name: string;
  /** Compose project on the server. */
  project: string;
}

/**
 * Internal API for add-ons that work with installed applications (e.g. Backups), like the Container Manager's module
 * API. Read-only and without values or secrets; the calling add-on authorizes its users.
 */
@Injectable()
export class AppStoreModuleApi {
  constructor(private readonly installations: AppStoreInstallationsRepository) {}

  /** Installed applications of a service (without the shared ingress). */
  async listProjects(itemId: string): Promise<AppStoreProjectRef[]> {
    return (await this.installations.findByItem(itemId))
      .filter((installation) => installation.role === 'app')
      .map((installation) => ({
        installationId: installation.id,
        name: installation.name,
        project: installation.project,
      }));
  }
}
