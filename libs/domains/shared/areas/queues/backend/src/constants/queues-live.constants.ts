import { QUEUES_AREA, QUEUES_READ_SCOPE } from '@forepath/queues-api';
import { live } from '@forepath/shared/backend/util-live';

import { QueuesLiveAccess } from '../guards/queues-live.access';

/** Changes carry the name of the queue as id. Without an id, the state of a service has changed. */
export const QUEUES_LIVE = live(QUEUES_AREA, { access: QueuesLiveAccess, scope: QUEUES_READ_SCOPE });
