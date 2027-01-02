import type { QuickSearchPageArea } from '@forepath/decabill/frontend/util-contributor-host';

export interface QuickSearchPage {
  path: string;
  label: string;
  /** Where the page is: its area, or the page a tab belongs to. */
  hint: string | null;
  icon: string;
  area: QuickSearchPageArea;
  /** Everything the page is found by besides its label. */
  terms: string[];
}

export interface QuickSearchRoutePage {
  path: string;
  title: string;
}
