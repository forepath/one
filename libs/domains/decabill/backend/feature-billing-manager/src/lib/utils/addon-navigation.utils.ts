/** Sidebar area of an add-on navigation entry. */
export type AddonNavigationArea = 'customer' | 'admin';

/** Context passed to an entry's own visibility rule. */
export interface AddonNavigationVisibilityContext {
  userId: string;
  /** True for admins and managers. */
  isAdmin: boolean;
}

/**
 * Sidebar entry contributed by an add-on module (e.g. a customer "Networks" area). The console renders the entry only
 * when the backend lists it for the user AND the console contributor registers a page for the same id.
 */
export interface AddonNavigationEntryDefinition {
  /** Stable id (console page key; console route `/addons/<id>` or `/administration/extensions/<id>`), lowercase slug, max 64 chars. */
  readonly id: string;
  readonly area: AddonNavigationArea;
  /** Fallback label (the console prefers its localized page label). */
  readonly label: string;
  /** Bootstrap icon name without the `bi-` prefix (e.g. `diagram-3`). */
  readonly icon: string;
  /** Lower sorts first (ties by id). */
  readonly order: number;
  /**
   * Optional visibility rule replacing the default. Defaults: customer entry = an active plan offers an
   * active catalog add-on of this module or one of the user's services has a pending or active one; admin entry = the user is admin
   * or manager, an active catalog add-on of this module exists and at least one service of the tenant uses it. Runs with a timeout; errors and timeouts hide the entry.
   */
  isVisible?(ctx: AddonNavigationVisibilityContext): Promise<boolean>;
}

/** Entry as returned by `GET /contributor/navigation`. */
export interface ResolvedAddonNavigationEntry {
  id: string;
  label: string;
  icon: string;
  order: number;
  moduleKey: string;
  /** Display name of the add-on module (e.g. `Interconnect`). */
  moduleName: string;
}

export const ADDON_NAVIGATION_ENTRY_ID_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
export const ADDON_NAVIGATION_ICON_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const ADDON_NAVIGATION_LABEL_MAX_LENGTH = 100;

/** True when a module-declared entry is well-formed (malformed entries are skipped, never rendered). */
export function isValidAddonNavigationEntry(entry: AddonNavigationEntryDefinition | null | undefined): boolean {
  if (!entry || typeof entry !== 'object') {
    return false;
  }

  if (entry.area !== 'customer' && entry.area !== 'admin') {
    return false;
  }

  if (typeof entry.id !== 'string' || !ADDON_NAVIGATION_ENTRY_ID_PATTERN.test(entry.id)) {
    return false;
  }

  if (typeof entry.icon !== 'string' || !ADDON_NAVIGATION_ICON_PATTERN.test(entry.icon)) {
    return false;
  }

  const label = typeof entry.label === 'string' ? entry.label.trim() : '';

  if (!label || label.length > ADDON_NAVIGATION_LABEL_MAX_LENGTH) {
    return false;
  }

  return typeof entry.order === 'number' && Number.isFinite(entry.order);
}

export function sortResolvedNavigationEntries(entries: ResolvedAddonNavigationEntry[]): ResolvedAddonNavigationEntry[] {
  return [...entries].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
