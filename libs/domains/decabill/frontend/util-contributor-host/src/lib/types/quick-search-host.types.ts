import type {
  QuickSearchKind,
  QuickSearchLink,
  QuickSearchTarget,
} from '@forepath/shared/frontend/util-contributor-ui';

/** A navigation entry the user sees, with the name of the area it is in. */
export interface QuickSearchNavEntry {
  item: {
    label: string;
    title: string;
    /** Bootstrap icon with `bi-`. */
    icon: string;
    routerLink: string[];
    activePaths: string[];
  };
  group?: string;
}

/** A found record, as far as its link needs it. */
export interface QuickSearchedRecord extends QuickSearchTarget {
  type: string;
  title: string;
  number: string | null;
  section: 'detail' | 'open' | 'history' | null;
}

/** Name and icon of a kind of record, and the page of its records. */
export interface QuickSearchRecordKind extends QuickSearchKind {
  link: (record: QuickSearchedRecord) => QuickSearchLink;
}

export interface QuickSearchPageText {
  /** Name of a page whose route title is the one of its area (tabs). */
  label?: string;
  /** Other words people look for, separated by commas. */
  keywords?: string;
}

/** Part of the console a page belongs to. `shared` pages are the same in both. */
export type QuickSearchPageArea = 'user' | 'admin' | 'shared';

/** What the quick search has to know about the pages and records of this console. */
export interface QuickSearchHostApi {
  /** Kinds of records, those of add-ons included, by the type that the server answers with. */
  listKinds(): Readonly<Record<string, QuickSearchRecordKind>>;
  /** Extra words by the path of the page. */
  listPageTexts(): Readonly<Record<string, QuickSearchPageText>>;
  /** Pages behind a route parameter, which the routes do not list. */
  listParameterPages(): readonly string[];
  /** Guards that let the person pass. Pages behind another guard are not offered. */
  listOpenGuards(options: { isAdminOnlyOpen: boolean }): ReadonlySet<unknown>;
  findPageArea(path: string): QuickSearchPageArea;
}
