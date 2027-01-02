import { inject } from '@angular/core';

import { collectContributorLazyTabs } from '../contributors/contributor-ui.registry';
import { CONTRIBUTOR_UI_MODULES } from '../contributors/contributor-ui.tokens';
import type { LazyServiceTab } from '../contributors/contributor-ui.types';

/** Service tabs of the contributors by tab id. They load when somebody opens them. Needs an injection context. */
export function injectServiceTabs(): Readonly<Record<string, LazyServiceTab>> {
  return collectContributorLazyTabs(inject(CONTRIBUTOR_UI_MODULES));
}
