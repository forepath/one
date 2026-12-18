import type { ContributorUiModule } from '../contributor-ui.types';

/**
 * Compile-time Agenstra Controller integrated stack UI (contributor `agenstra-controller`). The stack itself (labels, product fields,
 * compatibility) comes from its integrated script; extra tabs, routes, NgRx and nav ship here when added.
 */
export const agenstraControllerContributorUi: ContributorUiModule = {
  tabComponents: {},
  routes: {
    customer: [],
    admin: [],
  },
  navItems: {
    customer: [],
    admin: [],
  },
};
