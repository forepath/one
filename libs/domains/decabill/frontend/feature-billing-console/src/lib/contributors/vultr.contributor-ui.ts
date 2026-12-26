import type { ContributorUiModule } from './contributor-ui.types';

/** Compile-time Vultr provider UI. Extra tabs/routes/nav ship here when added. */
export const vultrContributorUi: ContributorUiModule = {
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
