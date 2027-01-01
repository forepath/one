import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import type { AddonNavigationVisibilityContext } from '../../utils/addon-navigation.utils';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';

import {
  DOMAIN_CONTACTS_ENTRY_ID,
  DOMAIN_CONTACTS_ICON,
  DOMAIN_DISPLAY_NAME,
  DOMAIN_DNS_MODULE_KEY,
  DOMAIN_MODULE_KEY,
  DOMAIN_NAVIGATION_ENTRY_ID,
  DOMAIN_NAVIGATION_ICON,
  DOMAIN_RECONCILE_INTERVAL_MS,
  DOMAIN_RECONCILE_JOB,
  DOMAIN_TAB_ID,
  DOMAIN_ACCOUNT_CHECK_INTERVAL_MS,
  DOMAIN_ACCOUNT_CHECK_JOB,
  DOMAIN_TLD_CHECK_INTERVAL_MS,
  DOMAIN_TLD_JOB,
} from './constants/domain-manager.constants';
import { DOMAIN_SETTINGS } from './constants/domain-manager.settings';
import { DOMAIN_QUICK_SEARCH } from './domain-manager.quick-search';
import type { DomainLifecycleService } from './services/domain-lifecycle.service';
import type { DomainOrderingService } from './services/domain-ordering.service';
import type { DomainTldsService } from './services/domain-tlds.service';
import type { DomainsService } from './services/domains.service';

export interface DomainManagerModuleDeps {
  domains?: DomainsService;
  lifecycle?: DomainLifecycleService;
  ordering?: DomainOrderingService;
  tlds?: DomainTldsService;
}

/**
 * First-party Domain add-on module: delivers services whose provider is a registrar (`serviceKind: 'domain'`). It needs
 * the DNS add-on, which holds the zone of the domain. The registrars themselves are providers like server providers.
 */
export function createBuiltinAddonModules(deps: DomainManagerModuleDeps = {}): BillingAddonModule[] {
  const { domains, lifecycle, ordering, tlds } = deps;

  return [
    {
      key: DOMAIN_MODULE_KEY,
      displayName: DOMAIN_DISPLAY_NAME,
      serviceKinds: ['domain'],
      ...(ordering ? { ordering } : {}),
      // Integrated add-on: always in the catalog (active, not deletable); every domain plan has it.
      integratedCatalogAddon: {
        key: DOMAIN_MODULE_KEY,
        name: DOMAIN_DISPLAY_NAME,
        description: 'Domain registration, transfer, renewal and settings at a registrar.',
      },
      requiredModules: [{ moduleKey: DOMAIN_DNS_MODULE_KEY }],
      settings: DOMAIN_SETTINGS,
      quickSearch: DOMAIN_QUICK_SEARCH,
      serviceTabs: [{ id: DOMAIN_TAB_ID, label: DOMAIN_DISPLAY_NAME, order: 10 }],
      navigationEntries: domains
        ? (['customer', 'admin'] as const).flatMap((area) => {
            const isVisible = async (ctx: AddonNavigationVisibilityContext): Promise<boolean> =>
              area === 'customer' ? domains.isVisible(ctx.userId) : ctx.isAdmin && (await domains.isVisible());

            return [
              {
                id: DOMAIN_NAVIGATION_ENTRY_ID,
                area,
                label: 'Domains',
                icon: DOMAIN_NAVIGATION_ICON,
                order: 97,
                isVisible,
              },
              {
                id: DOMAIN_CONTACTS_ENTRY_ID,
                area,
                label: 'Domain contacts',
                icon: DOMAIN_CONTACTS_ICON,
                order: 98,
                isVisible,
              },
            ];
          })
        : [],
      jobs:
        lifecycle && tlds
          ? [
              {
                key: DOMAIN_RECONCILE_JOB,
                intervalMs: clampContributorJobIntervalMs(DOMAIN_RECONCILE_INTERVAL_MS),
                run: () => lifecycle.runDue(),
              },
              {
                key: DOMAIN_TLD_JOB,
                intervalMs: clampContributorJobIntervalMs(DOMAIN_TLD_CHECK_INTERVAL_MS),
                run: () => tlds.refreshDue(),
              },
              {
                key: DOMAIN_ACCOUNT_CHECK_JOB,
                intervalMs: clampContributorJobIntervalMs(DOMAIN_ACCOUNT_CHECK_INTERVAL_MS),
                run: () => tlds.checkAccounts(),
              },
            ]
          : [],
      async provision(ctx): Promise<void> {
        await lifecycle?.provision(ctx.subscriptionId);
      },
      async teardown(ctx): Promise<void> {
        await lifecycle?.endContract(ctx.subscriptionId);
      },
    },
  ];
}
