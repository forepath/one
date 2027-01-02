import type { WorkspaceListener, WorkspaceRecord } from '@agenstra/workspaces-api';
import { Injectable } from '@nestjs/common';

import { StatisticsEntityType } from '../entities/statistics-entity-event.entity';
import { StatisticsService } from '../services/statistics.service';

/** Counts new, changed and removed workspaces. */
@Injectable()
export class StatisticsOfWorkspacesService implements WorkspaceListener {
  constructor(private readonly statistics: StatisticsService) {}

  async onCreated({ id }: WorkspaceRecord, userId?: string): Promise<void> {
    await this.statistics.recordEntityCreated(StatisticsEntityType.CLIENT, id, {}, userId);
  }

  async onUpdated({ id }: WorkspaceRecord, userId?: string): Promise<void> {
    await this.statistics.recordEntityUpdated(StatisticsEntityType.CLIENT, id, {}, userId);
  }

  async onRemoved({ id }: WorkspaceRecord, userId?: string): Promise<void> {
    await this.statistics.recordEntityDeleted(StatisticsEntityType.CLIENT, id, userId);
  }
}
