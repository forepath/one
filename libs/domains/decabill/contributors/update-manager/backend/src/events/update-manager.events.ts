import { event, eventKey } from '@forepath/shared/backend/util-contributors';

import { UpdateManagerRunPayload } from '../dto/update-manager-events.dto';

/** A later finished task of the same action ends a failed one: an install does not end a failed upgrade. */
const runFailedKey = eventKey('system_update.failed', 'itemId', 'action');
const RUN = { payload: UpdateManagerRunPayload, scope: 'system_updates:read', webhook: true } as const;
const RUN_PARAMS = ['subscriptionId', 'itemId', 'runId', 'action', 'manager', 'packageCount'] as const;

export const UPDATE_MANAGER_EVENTS = [
  event('system_update.completed', {
    ...RUN,
    notice: {
      audience: 'customer',
      // A refresh only loads the package lists again: it is no news and ends no problem.
      severity: ({ action }) => (action === 'refresh' ? null : 'success'),
      params: RUN_PARAMS,
      resolves: (data) => (data.action === 'refresh' ? null : runFailedKey(data)),
    },
  }),
  event('system_update.failed', {
    ...RUN,
    notice: {
      audience: 'customer',
      severity: 'danger',
      params: [...RUN_PARAMS, 'exitCode'],
      resolveKey: runFailedKey,
    },
  }),
];
