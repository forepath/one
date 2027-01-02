import type { Type } from '@angular/core';
import { defineDecabillAreaUi } from '@forepath/decabill/frontend/util-contributor-host';

import { SEARCH_SETTING_LABELS } from './labels/search-settings.labels';
import { searchNotices } from './labels/search.notices';

/** The quick search in the top bar, and the texts about the search index. */
export default defineDecabillAreaUi({
  key: 'search',
  displayName: () => $localize`:@@search-title:Search`,
  labels: { settings: SEARCH_SETTING_LABELS },
  notices: searchNotices,
});

/** The application places it into its top bar. */
export const loadQuickSearch = async (): Promise<Type<unknown>> =>
  (await import('./components/quick-search/quick-search.component')).QuickSearchComponent;
