import { OidcAuthModule } from '@forepath/identity/backend';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';

import { billingPatScopes } from '../auth/billing-pat.scopes';

import { BILLING_JWT_AUDIENCE } from './billing-jwt-audience';

/**
 * OIDC-mode auth for billing-manager with Decabill PAT scope catalog (includes the PAT stack).
 * Registered lazily by the app module (only when AUTHENTICATION_METHOD=oidc) because it resolves JWT_SECRET.
 */
export function createBillingOidcAuthModule(registrations?: RegistrationSet) {
  return OidcAuthModule.register({
    patScopeCatalog: billingPatScopes(registrations),
    jwtAudience: BILLING_JWT_AUDIENCE,
  });
}
