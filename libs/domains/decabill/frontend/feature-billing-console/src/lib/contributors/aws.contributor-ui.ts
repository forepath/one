import type { ContributorUiModule } from './contributor-ui.types';

/** Compile-time AWS provider UI. Extra tabs/routes/nav ship here when added. */
export const awsContributorUi: ContributorUiModule = {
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
