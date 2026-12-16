import type { ContributorUiModule } from '../contributor-ui.types';

/**
 * Compile-time Agenstra Manager integrated stack UI (contributor `agenstra-manager`). The stack itself (labels, product fields,
 * compatibility) comes from its integrated script; extra tabs, routes, NgRx and nav ship here when added.
 */
export const agenstraManagerContributorUi: ContributorUiModule = {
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
