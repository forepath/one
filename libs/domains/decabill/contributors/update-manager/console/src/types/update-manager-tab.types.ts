import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { UpdateManagerPackageManager, UpdateManagerSelection } from './update-manager.types';

/** Action that is carried out after the person has confirmed it. */
export interface UpdateManagerConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  run: () => void;
}

/** Dialog for typed package names. */
export interface UpdateManagerPackagesRequest {
  mode: 'install' | 'remove';
  manager: UpdateManagerPackageManager;
}

/** One row of the list on the left. */
export interface UpdateManagerRow {
  ref: UpdateManagerSelection;
  title: string;
  meta: string | null;
  /** Object state (tinted tone badge), e.g. up to date, read only, task status. */
  state: FpcTableState | null;
  /** Counter at the row end; `warning` tints it for security updates. */
  counter?: { label: string; tone: 'warning' | null } | null;
  /** Lower-case text the search matches against. */
  haystack: string;
}

export interface UpdateManagerRowGroup {
  type: 'managers' | 'runs';
  title: string;
  rows: UpdateManagerRow[];
}
