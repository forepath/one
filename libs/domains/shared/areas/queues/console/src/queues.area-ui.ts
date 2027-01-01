import type { CanActivateFn, Route } from '@angular/router';
import { buildPageTitle } from '@forepath/shared/frontend/util-configuration';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { QueuesService } from './services/queues.service';
import { queuesEffects } from './state/queues/queues.effects';
import { QueuesFacade } from './state/queues/queues.facade';
import { QUEUES_STATE, queuesReducer } from './state/queues/queues.reducer';

/** The Queues page for administrators. The application provides `QUEUES_ENVIRONMENT` and the guards. */
export function createQueuesRoutes(canActivate: CanActivateFn[], path = 'queues'): Route[] {
  const title = (): string => buildPageTitle($localize`:@@queues-title:Queues`);

  return [
    {
      path,
      canActivate,
      providers: [
        QueuesService,
        QueuesFacade,
        provideState(QUEUES_STATE, queuesReducer),
        provideEffects(queuesEffects),
      ],
      children: [
        {
          path: '',
          title,
          loadComponent: () => import('./pages/queues-page/queues-page.component').then((m) => m.QueuesPageComponent),
        },
        {
          path: ':queue',
          title,
          loadComponent: () =>
            import('./pages/queue-jobs-page/queue-jobs-page.component').then((m) => m.QueueJobsPageComponent),
        },
      ],
    },
  ];
}
