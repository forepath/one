import type { QuickSearchPageText, QuickSearchRecordKind } from '@forepath/decabill/frontend/util-contributor-host';

/**
 * What a business area adds to the quick search. Everything is optional: pages come from the navigation and the routes,
 * so a page without a text is found by its name, its description and its area. The functions run after the locale is
 * loaded.
 */
export interface QuickSearchPart {
  kinds?: () => Record<string, QuickSearchRecordKind>;
  /** Extra words by the path of the page. */
  pageTexts?: () => Record<string, QuickSearchPageText>;
  parameterPages?: readonly string[];
}
