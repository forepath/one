import { openInArea, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const accountsQuickSearch: QuickSearchPart = {
  kinds: () => ({
    users: {
      label: $localize`:@@featureContainer-users:Users`,
      icon: 'people',
      link: openInArea({
        admin: ({ parentId }) => (parentId ? page('/administration/customer-profiles', parentId) : page('/users')),
      }),
    },
  }),
  pageTexts: () => ({
    '/users': { keywords: $localize`:@@featureQuickSearch-kwUsers:account, login, role, lock, manager, admin` },
    '/settings/security': {
      keywords: $localize`:@@featureQuickSearch-kwSecurity:password, two-factor, 2FA, passkey, security key, sessions, email`,
    },
    '/settings/tokens': { keywords: $localize`:@@featureQuickSearch-kwTokens:API key, personal access token, PAT` },
    '/settings/apps': { keywords: $localize`:@@featureQuickSearch-kwAuthorizedApps:connected apps, OAuth, access` },
    '/apps': { keywords: $localize`:@@featureQuickSearch-kwApps:OAuth, OpenID Connect, client, single sign-on` },
  }),
};
