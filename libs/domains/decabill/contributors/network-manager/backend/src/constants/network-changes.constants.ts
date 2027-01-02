import type { PlannedChange } from '../types/network-manager.types';

/**
 * A `pending` change older than this has lost its request (API restart between apply and confirmation): longer than
 * apply (3 min) + confirmation (90 s) + the longest rollback window (600 s).
 */
export const OPEN_CHANGE_GRACE_MS = 15 * 60_000;

/** Plan without any work: ends before the change row. */
export const EMPTY_PLAN: PlannedChange = {
  kind: 'noop',
  details: {},
  files: [],
  apply: '',
  rollback: '',
  audit: { action: 'noop', resourceType: 'owned_change', resourceId: '-' },
};
