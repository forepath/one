import type { ContributorUiModule } from './contributor-ui.types';

/** Compile-time Akamai (Linode) provider UI. Extra tabs/routes/nav ship here when added. */
export const linodeContributorUi: ContributorUiModule = {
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
