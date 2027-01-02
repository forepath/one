import { UsersAuthModule } from '@forepath/identity/backend';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';

import { billingPatScopes } from '../auth/billing-pat.scopes';

import { BILLING_JWT_AUDIENCE } from './billing-jwt-audience';

/**
 * Users-mode auth for billing-manager with Decabill PAT scope catalog.
 */
export function createBillingUsersAuthModule(registrations?: RegistrationSet) {
  return UsersAuthModule.register({
    patScopeCatalog: billingPatScopes(registrations),
    jwtAudience: BILLING_JWT_AUDIENCE,
  });
}
