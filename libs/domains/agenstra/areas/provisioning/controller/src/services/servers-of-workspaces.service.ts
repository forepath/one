import type { WorkspaceDetails, WorkspaceDetailsSource, WorkspaceRemover } from '@agenstra/workspaces-api';
import { Injectable } from '@nestjs/common';

import { ProvisionedServersService } from './provisioned-servers.service';

/** Workspaces on servers that the application has ordered itself. */
@Injectable()
export class ServersOfWorkspacesService implements WorkspaceDetailsSource, WorkspaceRemover {
  constructor(private readonly servers: ProvisionedServersService) {}

  async describeWorkspace(workspaceId: string): Promise<WorkspaceDetails> {
    return { isAutoProvisioned: (await this.servers.findByWorkspace(workspaceId)) !== null };
  }

  /** Deletes the server first. Without one, the workspace is removed in the usual way. */
  async removeWorkspace(workspaceId: string): Promise<boolean> {
    const server = await this.servers.findByWorkspace(workspaceId);

    if (server) await this.servers.remove(server);

    return server !== null;
  }
}
