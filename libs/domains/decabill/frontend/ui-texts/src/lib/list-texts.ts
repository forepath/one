import {
  fpcBulkSummary,
  fpcCopyIdMenuItem,
  type FpcBulkResult,
  type FpcMenuItem,
} from '@forepath/shared/frontend/ui-components';

import { DB_DL_BULK_LABELS, DB_DL_COPY_ID, DB_DL_OPEN } from './constants/list-texts.constants';

/** Result of a bulk action, shown as a toast via `NotifyService.result(...)`. */
export type DbBulkResult = { tone: 'success' | 'warning' | 'danger'; message: string };

/** ⋮ "Open" (the row's primary action, also on click). */
export function dbOpenItem(): FpcMenuItem {
  return { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' };
}

/** ⋮ "Copy ID" (ids are never shown as data). */
export function dbCopyIdItem(): FpcMenuItem {
  return fpcCopyIdMenuItem(DB_DL_COPY_ID);
}

/** The result summary after a bulk action (pass it to `NotifyService.result(...)`). */
export function dbBulkSummary<T>(result: FpcBulkResult<T>, name: (item: T) => string): DbBulkResult {
  return fpcBulkSummary(result, name, DB_DL_BULK_LABELS);
}
