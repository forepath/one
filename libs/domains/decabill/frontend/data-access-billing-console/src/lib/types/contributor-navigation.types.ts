/** Sidebar area of an add-on navigation entry. */
export type ContributorNavigationArea = 'customer' | 'admin';

/** One sidebar entry contributed by an add-on module (`GET /contributor/navigation`). */
export interface ContributorNavigationEntry {
  /** Route segment (`/addons/<id>` or `/administration/extensions/<id>`) and console page key. */
  id: string;
  /** Fallback label; the console prefers the localized label of its page. */
  label: string;
  /** Bootstrap icon name without the `bi-` prefix. */
  icon: string;
  order: number;
  moduleKey: string;
  /** Display name of the add-on module (e.g. `Interconnect`). */
  moduleName: string;
}

export interface ContributorNavigationResponse {
  customer: ContributorNavigationEntry[];
  admin: ContributorNavigationEntry[];
}
