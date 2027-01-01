import type { Params } from '@angular/router';
import type { QuickSearchRecord } from '@forepath/decabill/frontend/data-access-billing-console';

export interface QuickSearchLink {
  commands: string[];
  queryParams?: Params;
}

/** How the quick search names and shows a kind of record. */
export interface QuickSearchKind {
  /** Name of the group. */
  label: string;
  /** Bootstrap icon without `bi-`. */
  icon: string;
}

/** Kind of an add-on module, with the page of its records. */
export interface ModuleQuickSearchKind extends QuickSearchKind {
  link: (record: QuickSearchRecord) => QuickSearchLink;
}

/** Kinds of a module, keyed by the type its backend module answers with (`<module key>.<kind>`). */
export type ModuleQuickSearchKinds = Record<string, ModuleQuickSearchKind>;
