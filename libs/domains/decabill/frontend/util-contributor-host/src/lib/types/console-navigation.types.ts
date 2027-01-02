/** A link in the sidebar. Its texts are translated. */
export interface ConsoleNavItem {
  activePaths: string[];
  /** Paths below an active path that belong to another item (e.g. Documents is not active on its Templates page). */
  inactivePaths?: string[];
  /** Bootstrap icon with `bi-`. */
  icon: string;
  label: string;
  navKey?: string;
  routerLink: string[];
  title: string;
}

/** What decides which entries somebody sees. */
export interface NavigationViewer {
  /** Administrators only. Managers see the rest of the administration. */
  isFullAdmin: boolean;
  areGlobalViewsAllowed: boolean;
  isDatevExportEnabled: boolean;
  isAccountingEnabled: boolean;
  /** Signs in with email and password. */
  hasPassword: boolean;
  /** Signs in as a person and not with a key of the application. */
  isPerson: boolean;
}

export type AdminNavGroupKey =
  | 'overview'
  | 'sales'
  | 'finance'
  | 'operations'
  | 'documents'
  | 'catalog'
  | 'hr'
  | 'extensions'
  | 'system';

export interface AdminNavGroup {
  key: AdminNavGroupKey;
  icon: string;
  label: string;
  title: string;
  /** Stays a group with a single page. */
  keepGroup?: boolean;
}

/** Entries are sorted by `position`, which leaves gaps of ten. */
export interface NavigationEntry {
  position: number;
  item: ConsoleNavItem;
  /** Without it everybody sees the entry. */
  isVisible?: (viewer: NavigationViewer) => boolean;
}

export interface AdminNavigationEntry extends NavigationEntry {
  group: AdminNavGroupKey;
}

export interface AccountNavigationEntry extends NavigationEntry {
  /** Not offered while the administration is open. */
  isCustomerPage?: boolean;
}

/** The pages of one business area in the sidebar. */
export interface NavigationPart {
  customer?: readonly NavigationEntry[];
  admin?: readonly AdminNavigationEntry[];
  /** In the menu of the account. */
  account?: readonly AccountNavigationEntry[];
}
