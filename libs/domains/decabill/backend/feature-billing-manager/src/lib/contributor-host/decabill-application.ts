import { POSTAL_PROVIDERS, type PostalProvidersApi } from '@decabill/output-api';
import {
  accountingCountry,
  addon,
  collectionProvider,
  listServiceRelations,
  DECABILL_CONTRIBUTOR_FAMILIES,
  DECABILL_HOST_API_VERSIONS,
  type DecabillContributorFamily,
  dnsProvider,
  integratedStack,
  paymentProcessor,
  type PostalProvider,
  postalProvider,
  scriptModule,
  shipmentCarrier,
} from '@forepath/decabill/backend/util-contributor-host';
import {
  accept,
  checkRegistrations,
  defineContributorApplication,
  type ExternalRegistration,
  type Registration,
  type RegistrationSet,
} from '@forepath/shared/backend/util-contributors';
import { Logger } from '@nestjs/common';

import { BILLING_PAT_SCOPES } from '../auth/billing-pat.scopes';
import { BILLING_SETTINGS } from '../constants/billing-settings.catalog';
import { DnsProviderFactory } from '../dns/providers/dns-provider.factory';
import { CollectionProviderFactory } from '../dunning/collection-providers/collection-provider.factory';
import { BILLING_NOTIFICATION_EVENTS } from '../notifications/billing-notification.events';
import { PaymentProcessorFactory } from '../payment-processors/payment-processor.factory';
import { PLATFORM_CONTRIBUTIONS } from '../platform-contributions/platform-contributions.constants';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { IntegratedStackRegistryService } from '../services/integrated-stack-registry.service';
import { ScriptModuleRegistryService } from '../services/script-module-registry.service';
import { allowedContributorControllerPaths } from '../utils/contributor-nest.types';

import { acceptCloudProviders } from './cloud-providers/register-cloud-provider';
import { ADDON_SURFACES } from './constants/addon-surfaces.constants';
import { acceptDomainRegistrars } from './domain-registrars/register-domain-registrar';

/** What contributors can add to Decabill. */
export const DECABILL_APPLICATION = defineContributorApplication({
  id: 'decabill',
  apiVersions: DECABILL_HOST_API_VERSIONS,
  families: DECABILL_CONTRIBUTOR_FAMILIES,
  accepts: [
    acceptCloudProviders,
    acceptDomainRegistrars,
    accept(addon, ({ registration, get }, module) => {
      const registry = get(AddonModuleRegistryService);

      registry.register(module);
      registry.extend(registration.key, () => listServiceRelations(registration));
    }),
    ...ADDON_SURFACES,
    accept(dnsProvider, ({ get }, provider) => get(DnsProviderFactory).contribute(provider)),
    accept(paymentProcessor, ({ get }, processor) => get(PaymentProcessorFactory).contribute(processor)),
    accept(postalProvider, ({ get }, provider) =>
      get<PostalProvidersApi<PostalProvider>>(POSTAL_PROVIDERS).contribute(provider),
    ),
    accept(collectionProvider, ({ get }, provider) => get(CollectionProviderFactory).contribute(provider)),
    accept(integratedStack, ({ get }, stack) => get(IntegratedStackRegistryService).register(stack)),
    accept(scriptModule, ({ get }, script) => get(ScriptModuleRegistryService).register(script)),
    // Read by the services that need them, see `AccountingCountriesService` and `ShipmentCarriersService`
    accept(accountingCountry, () => undefined),
    accept(shipmentCarrier, () => undefined),
  ],
  tablePrefix: ({ key }) => `billing_${key.replaceAll('-', '_')}_`,
  checkRoute: ({ route }, { key, family }) => {
    const path = route.slice(route.indexOf(' ') + 1).replace(/^\//, '');
    const allowed = allowedContributorControllerPaths((family ?? 'addon') as DecabillContributorFamily, key);

    return allowed.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
      ? null
      : `has the route "${route}", which is not below one of its own paths (${allowed.join(', ')})`;
  },
});

/** Checks the areas and contributors of Decabill and puts them in order, before anything starts. */
export function checkDecabillRegistrations(
  builtIn: readonly Registration[],
  external: readonly ExternalRegistration[] = [],
): RegistrationSet {
  const logger = new Logger('Contributors');

  return checkRegistrations({
    application: DECABILL_APPLICATION,
    builtIn: [...builtIn, ...PLATFORM_CONTRIBUTIONS],
    external,
    hostScopes: BILLING_PAT_SCOPES,
    hostEvents: BILLING_NOTIFICATION_EVENTS,
    hostSettings: BILLING_SETTINGS.map(({ key }) => key),
    onWarning: ({ key, message }) => logger.warn(`The contributor "${key}" ${message}`),
  });
}
