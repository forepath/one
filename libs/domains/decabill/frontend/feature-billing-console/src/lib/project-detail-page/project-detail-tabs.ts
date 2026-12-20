export const PROJECT_DETAIL_TABS = ['board', 'milestones', 'time', 'travel', 'documents', 'statistics'] as const;

export type ProjectDetailTab = (typeof PROJECT_DETAIL_TABS)[number];

/** Tabs only the admin view offers (customers land on the board instead). */
export const PROJECT_DETAIL_ADMIN_TABS: readonly ProjectDetailTab[] = ['documents', 'statistics'];

export function isProjectDetailTab(value: string | null | undefined): value is ProjectDetailTab {
  return PROJECT_DETAIL_TABS.includes(value as ProjectDetailTab);
}

/** Whether the view may show the tab (admin-only tabs are never offered to customers). */
export function isProjectDetailTabAllowed(tab: ProjectDetailTab, isAdminView: boolean): boolean {
  return isAdminView || !PROJECT_DETAIL_ADMIN_TABS.includes(tab);
}

/** Tab of the URL segment; unknown tabs and admin-only tabs outside the admin view fall back to the board. */
export function parseProjectDetailTab(value: string | null | undefined, isAdminView = false): ProjectDetailTab {
  return isProjectDetailTab(value) && isProjectDetailTabAllowed(value, isAdminView) ? value : 'board';
}
