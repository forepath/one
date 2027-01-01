import type { ServiceDetailTabDto, ServiceKind } from '@forepath/decabill/frontend/data-access-billing-console';

export const DETAILS_TAB_ID = 'details';
/** Built-in tab of services with a node agent (status, listener, operations). */
export const NODE_AGENT_TAB_ID = 'node-agent';
/** After the contributor tabs: the agent is plumbing, the product tabs come first. */
const NODE_AGENT_TAB_ORDER = 10_000;

/** Tabs of a service incl. the built-in Node agent tab (only when the service has an agent). */
export function withBuiltInServiceTabs(
  tabs: ServiceDetailTabDto[] | null | undefined,
  hasNodeAgent: boolean,
  serviceKind?: ServiceKind,
): ServiceDetailTabDto[] {
  // The Domain tab shows everything about a domain; Details (server info, monitoring) stays only without other tabs.
  const own = serviceKind === 'domain' ? tabs?.filter((tab) => tab.id !== DETAILS_TAB_ID) : tabs;
  const base = own?.length ? own : [createDefaultDetailsTab()];

  if (!hasNodeAgent || base.some((tab) => tab.id === NODE_AGENT_TAB_ID)) return base;

  return [
    ...base,
    { id: NODE_AGENT_TAB_ID, label: 'Node agent', order: NODE_AGENT_TAB_ORDER, moduleKey: null, source: 'details' },
  ];
}

export function resolveServiceDetailTabLabel(
  tab: { id: string; label: string },
  detailsLabel: string,
  nodeAgentLabel = 'Node agent',
  contributorLabels: Readonly<Record<string, string>> = {},
): string {
  if (tab.id === DETAILS_TAB_ID) {
    return detailsLabel;
  }

  if (tab.id === NODE_AGENT_TAB_ID) {
    return nodeAgentLabel;
  }

  return contributorLabels[tab.id] ?? tab.label;
}

export function isDetailsTab(tabId: string | null | undefined): boolean {
  return !tabId || tabId === DETAILS_TAB_ID;
}

export function parseServiceDetailTabId(
  rawTab: string | null | undefined,
  tabs: ServiceDetailTabDto[] | null | undefined,
): string {
  const hasDetails = !tabs?.length || tabs.some((tab) => tab.id === DETAILS_TAB_ID);
  const fallback = hasDetails ? DETAILS_TAB_ID : sortServiceDetailTabs(tabs)[0].id;
  const trimmed = rawTab?.trim() ?? '';

  if (!trimmed) {
    return fallback;
  }

  if (!tabs?.length) {
    return trimmed === DETAILS_TAB_ID ? DETAILS_TAB_ID : fallback;
  }

  if (tabs.some((tab) => tab.id === trimmed)) {
    return trimmed;
  }

  return fallback;
}

export function createDefaultDetailsTab(): ServiceDetailTabDto {
  return { id: DETAILS_TAB_ID, label: 'Details', order: 0, moduleKey: null, source: 'details' };
}

export function sortServiceDetailTabs(tabs: ServiceDetailTabDto[] | null | undefined): ServiceDetailTabDto[] {
  if (!tabs?.length) {
    return [createDefaultDetailsTab()];
  }

  return [...tabs].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
