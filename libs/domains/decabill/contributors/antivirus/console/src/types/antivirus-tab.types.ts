import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { AntivirusSelection } from './antivirus.types';

/** Action that is carried out after the person has confirmed it. */
export interface AntivirusConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  run: () => void;
}

export interface AntivirusSidebarRow {
  selection: AntivirusSelection;
  title: string;
  meta: string | null;
  count: number | null;
  state: FpcTableState | null;
  testId: string;
}

export interface AntivirusSidebarGroup {
  key: 'status' | 'scans' | 'quarantine' | 'schedule';
  title: string;
  rows: AntivirusSidebarRow[];
}
