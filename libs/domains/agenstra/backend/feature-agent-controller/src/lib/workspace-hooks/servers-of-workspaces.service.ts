import type { WorkspaceDetails, WorkspaceDetailsSource, WorkspaceRemover } from '@agenstra/workspaces-api';
import { BadRequestException, Injectable } from '@nestjs/common';

import { ProvisioningReferencesRepository } from '../repositories/provisioning-references.repository';
import { ProvisioningService } from '../services/provisioning.service';

/** Workspaces on servers that the application has ordered itself. */
@Injectable()
export class ServersOfWorkspacesService implements WorkspaceDetailsSource, WorkspaceRemover {
  constructor(
    private readonly references: ProvisioningReferencesRepository,
    private readonly provisioning: ProvisioningService,
  ) {}

  async describeWorkspace(workspaceId: string): Promise<WorkspaceDetails> {
    return { isAutoProvisioned: (await this.references.findByClientId(workspaceId)) !== null };
  }

  /** Deletes the server first. Without one, the workspace is removed in the usual way. */
  async removeWorkspace(workspaceId: string): Promise<boolean> {
    try {
      await this.provisioning.deleteProvisionedServer(workspaceId);

      return true;
    } catch (error) {
      if (error instanceof BadRequestException && error.message.includes('provisioning reference')) return false;

      throw error;
    }
  }
}
