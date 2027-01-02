import { type ContributionType, defineContributionType } from '@forepath/shared/backend/util-contributors';

import type { DnsProvider } from '../dns/dns-provider.interface';
import type { DomainRegistrarApi } from '../domains/domain-registrar.types';
import type { ProviderEnvDefaultField } from '../servers/provider-detail.dto';

/** What the operator or a customer enters to sign in. The limits are for the settings page. */
export interface RegistrarCredential extends ProviderEnvDefaultField {
  /** Default: 128. */
  readonly maxLength?: number;
  readonly pattern?: string;
}

/** Somebody who registers domains for the operator or for customers. */
export interface DomainRegistrar {
  readonly api: DomainRegistrarApi;
  readonly credentials: readonly RegistrarCredential[];
  /** ISO 4217 currency of its prices. */
  readonly currency: string;
}

/** Offers domains of a registrar: `contributes: [domainRegistrar({ api: new DynadotClient(), … })]`. */
export const domainRegistrar: ContributionType<DomainRegistrar> = defineContributionType<DomainRegistrar>({
  id: 'decabill.domain-registrar',
  validate: ({ api, credentials }) => {
    if (typeof api?.listTlds !== 'function') return 'it cannot list its endings';

    return credentials?.length ? null : 'it names no credentials';
  },
});

/** Hosts DNS zones. Its type has to be the key of the contributor. */
export const dnsProvider: ContributionType<DnsProvider> = defineContributionType<DnsProvider>({
  id: 'decabill.dns-provider',
  validate: (provider, { key }) =>
    provider.getType?.() === key ? null : `its type "${provider.getType?.()}" is not "${key}"`,
});
