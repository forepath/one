import type { ContributorUiModule } from './contributor-ui.types';

/** Compile-time Azure provider UI. Extra tabs/routes/nav ship here when added. */
export const azureContributorUi: ContributorUiModule = {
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
