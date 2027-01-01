import {
  fpcBulkSummary,
  fpcCopyIdMenuItem,
  type FpcBulkResult,
  type FpcMenuItem,
} from '@forepath/shared/frontend/ui-components';

import { AG_DL_BULK_LABELS, AG_DL_COPY_ID, AG_DL_OPEN } from './constants/list-texts.constants';

/** ⋮ "Open" (the row's primary action, also on click). */
export function agOpenItem(): FpcMenuItem {
  return { id: 'open', label: AG_DL_OPEN, icon: 'box-arrow-up-right' };
}

/** ⋮ "Copy ID" (ids are never shown as data, D11). */
export function agCopyIdItem(): FpcMenuItem {
  return fpcCopyIdMenuItem(AG_DL_COPY_ID);
}

/** The page's result alert after a bulk action. */
export function agBulkSummary<T>(result: FpcBulkResult<T>, name: (item: T) => string) {
  return fpcBulkSummary(result, name, AG_DL_BULK_LABELS);
}
