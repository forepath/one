import type { WorkspaceRecord, WorkspacesApi } from '@agenstra/workspaces-api';
import { Injectable } from '@nestjs/common';

import { ClientsRepository } from '../repositories/clients.repository';
import { toWorkspaceRecord } from '../utils/workspace-records.utils';

/** Workspaces for other areas, without the credentials of their agent managers. */
@Injectable()
export class WorkspacesService implements WorkspacesApi {
  constructor(private readonly clients: ClientsRepository) {}

  async findById(id: string): Promise<WorkspaceRecord | null> {
    const client = await this.clients.findById(id);

    return client && toWorkspaceRecord(client);
  }

  async getById(id: string): Promise<WorkspaceRecord> {
    return toWorkspaceRecord(await this.clients.getById(id));
  }

  async listByIds(ids: string[]): Promise<WorkspaceRecord[]> {
    return (await this.clients.listByIds(ids)).map(toWorkspaceRecord);
  }

  async listIds(): Promise<string[]> {
    return await this.clients.listIds();
  }

  async listForStatistics(): Promise<Pick<WorkspaceRecord, 'id' | 'name' | 'endpoint' | 'authenticationType'>[]> {
    return await this.clients.listForStatistics();
  }

  async count(): Promise<number> {
    return await this.clients.count();
  }
}
