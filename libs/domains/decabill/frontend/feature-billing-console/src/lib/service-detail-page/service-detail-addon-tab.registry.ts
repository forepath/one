import { inject } from '@angular/core';

import { collectContributorLazyTabs, collectContributorTabComponents } from '../contributors/contributor-ui.registry';
import { CONTRIBUTOR_UI_MODULES } from '../contributors/contributor-ui.tokens';
import type { LazyServiceTab, ServiceDetailTabComponent } from '../contributors/contributor-ui.types';

export interface ServiceTabRegistry {
  /** Tabs of contributors in this library, by tab id. */
  components: Readonly<Record<string, ServiceDetailTabComponent>>;
  /** Tabs of contributor libraries. They load when somebody opens them. */
  lazy: Readonly<Record<string, LazyServiceTab>>;
}

/** All service tabs of the contributors. Needs an injection context. */
export function injectServiceTabs(): ServiceTabRegistry {
  const modules = inject(CONTRIBUTOR_UI_MODULES);

  return { components: collectContributorTabComponents(modules), lazy: collectContributorLazyTabs(modules) };
}
