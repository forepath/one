import {
  loadClientStatisticsChatIo$,
  loadClientStatisticsEgressEvents$,
  loadClientStatisticsEntityEvents$,
  loadClientStatisticsFilterDrops$,
  loadClientStatisticsFilterFlags$,
  loadClientStatisticsSummary$,
  loadStatisticsChatIo$,
  loadStatisticsEgressEvents$,
  loadStatisticsEntityEvents$,
  loadStatisticsFilterDrops$,
  loadStatisticsFilterFlags$,
  loadStatisticsSummary$,
  StatisticsFacade,
  statisticsReducer,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `statistics` adds to the console. */
export function createStatisticsParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'audit',
        canActivate: [authGuard],
        loadComponent: () => import('../audit/audit.component').then((m) => m.AuditComponent),
        title: $localize`:@@featureAgentConsole-auditTitle:Audit :: Agenstra`,
      },
    ],
    providers: [StatisticsFacade, provideState('statistics', statisticsReducer)],
    effects: {
      loadClientStatisticsSummary$,
      loadClientStatisticsChatIo$,
      loadClientStatisticsFilterDrops$,
      loadClientStatisticsFilterFlags$,
      loadClientStatisticsEntityEvents$,
      loadStatisticsSummary$,
      loadStatisticsChatIo$,
      loadStatisticsFilterDrops$,
      loadStatisticsFilterFlags$,
      loadStatisticsEntityEvents$,
      loadClientStatisticsEgressEvents$,
      loadStatisticsEgressEvents$,
    },
  };
}
