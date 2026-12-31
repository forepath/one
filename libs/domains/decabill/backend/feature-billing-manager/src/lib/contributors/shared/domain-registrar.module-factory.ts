import { CustomerCloudVerificationError } from '../../cloud-accounts/constants/customer-cloud.constants';
import type { BillingProviderModule } from '../../services/provider-module-registry.service';

import { RegistrarError, type DomainRegistrarApi } from './domain-registrar.types';

/** Provider module of a registrar: its domain API and the credential check of customer accounts. */
export function createDomainRegistrarModule(options: {
  providerId: string;
  catalogCurrency: string;
  api: DomainRegistrarApi;
}): BillingProviderModule {
  const { api } = options;

  return {
    id: options.providerId,
    catalogCurrency: options.catalogCurrency,
    domains: api,
    collectMeters: async () => [],
    // Reads only: registrars offer no way to check write access without changing something.
    verifyCredentials: async (credentials) => {
      try {
        await api.listDomains(credentials);

        return { valid: true };
      } catch (error) {
        const code = error instanceof RegistrarError ? error.code : null;

        if (code === 'credentials_rejected') return { valid: false, error: CustomerCloudVerificationError.REJECTED };

        if (code === 'ip_not_allowed') return { valid: false, error: CustomerCloudVerificationError.IP_NOT_ALLOWED };

        return { valid: false, error: CustomerCloudVerificationError.UNREACHABLE };
      }
    },
  };
}
