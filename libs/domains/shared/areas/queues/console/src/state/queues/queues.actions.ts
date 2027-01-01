import type { QueueJobDetails, QueueJobList, QueueSchedule, QueuesOverview } from '@forepath/queues-api';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { QueueJobQuery } from '../../types/queue-job-query.types';

export const QueuesActions = createActionGroup({
  source: 'Queues',
  events: {
    'Load Overview': emptyProps(),
    'Load Overview Success': props<{ overview: QueuesOverview }>(),
    'Load Schedules': emptyProps(),
    'Load Schedules Success': props<{ schedules: QueueSchedule[] }>(),
    'Load Jobs': props<{ query: QueueJobQuery }>(),
    'Load Jobs Success': props<{ jobs: QueueJobList }>(),
    'Load Job': props<{ queue: string; id: string }>(),
    'Load Job Success': props<{ job: QueueJobDetails }>(),
    'Close Job': emptyProps(),
    'Load Failure': props<{ error: string }>(),
    'Retry Job': props<{ queue: string; id: string }>(),
    'Retry Job Success': emptyProps(),
    'Run Schedule': props<{ name: string }>(),
    'Run Schedule Success': emptyProps(),
    /** A job or schedule could not be started. The page itself is still fine. */
    'Start Failure': props<{ error: string }>(),
  },
});
