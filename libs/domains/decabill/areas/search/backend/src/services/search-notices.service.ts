import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { SEARCH_EVENT_TYPES } from '../events/search.events';

/** Publishes what the jobs of the search index report. */
@Injectable()
export class SearchNoticesService {
  constructor(@Inject(EVENTS) private readonly events: EventsApi) {}

  reindexStarted(tenantId: string, entityTypes: string[]): void {
    this.events.publish(SEARCH_EVENT_TYPES.reindexStarted, {
      tenantId,
      entityTypes,
      startedAt: new Date().toISOString(),
    });
  }

  reindexCompleted(tenantId: string, entityTypes: string[]): void {
    this.events.publish(SEARCH_EVENT_TYPES.reindexCompleted, {
      tenantId,
      entityTypeCount: entityTypes.length,
      entityTypes,
      completedAt: new Date().toISOString(),
    });
  }

  reindexFailed(tenantId: string, message: string): void {
    this.events.publish(SEARCH_EVENT_TYPES.reindexFailed, {
      tenantId,
      message,
      error: message,
      failedAt: new Date().toISOString(),
    });
  }

  documentSyncFailed(
    { tenantId, entityType, id, action }: { tenantId: string; entityType: string; id: string; action: string },
    message: string,
  ): void {
    this.events.publish(SEARCH_EVENT_TYPES.documentSyncFailed, {
      tenantId,
      entityType,
      id,
      action,
      error: message,
      failedAt: new Date().toISOString(),
    });
  }
}
