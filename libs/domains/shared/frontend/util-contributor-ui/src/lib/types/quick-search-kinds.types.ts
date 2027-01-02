import type { Params } from '@angular/router';

/** A found record, as far as its link needs it. */
export interface QuickSearchTarget {
  area: 'customer' | 'admin';
  id: string;
  /** What the record belongs to, for example the subscription of a service. */
  parentId: string | null;
  /** Service the record belongs to. */
  itemId: string | null;
  /** Cluster the record runs in, if the product has clusters. */
  swarmId?: string | null;
}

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

/** Kind of record that a contributor adds, with the page of its records. */
export interface ContributorQuickSearchKind extends QuickSearchKind {
  link: (record: QuickSearchTarget) => QuickSearchLink;
}

/** Kinds of a contributor, keyed by the type that its backend answers with (`<key>.<kind>`). */
export type ContributorQuickSearchKinds = Record<string, ContributorQuickSearchKind>;
