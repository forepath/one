import type { ContributorUiModule } from './contributor-ui.types';

/** Compile-time dataforest provider UI. Extra tabs/routes/nav ship here when added. */
export const dataforestContributorUi: ContributorUiModule = {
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
