import type { WorkspaceListener, WorkspaceRecord } from '@agenstra/workspaces-api';
import { Injectable } from '@nestjs/common';

import { mapClientToSearchDocument } from '../search/agenstra-search-document.mapper';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';

/** Keeps workspaces in the search index. */
@Injectable()
export class SearchOfWorkspacesService implements WorkspaceListener {
  constructor(private readonly searchIndex: AgenstraSearchIndexService) {}

  async onCreated(workspace: WorkspaceRecord): Promise<void> {
    await this.searchIndex.upsertSafe('clients', mapClientToSearchDocument(workspace));
  }

  async onUpdated(workspace: WorkspaceRecord): Promise<void> {
    await this.searchIndex.upsertSafe('clients', mapClientToSearchDocument(workspace));
  }

  async onRemoved({ id }: WorkspaceRecord): Promise<void> {
    await this.searchIndex.deleteSafe('clients', id);
  }
}
