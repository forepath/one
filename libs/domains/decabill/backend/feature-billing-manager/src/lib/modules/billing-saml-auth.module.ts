import { SamlAuthModule } from '@forepath/identity/backend';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';

import { billingPatScopes } from '../auth/billing-pat.scopes';

import { BILLING_JWT_AUDIENCE } from './billing-jwt-audience';

/**
 * SAML-mode auth for billing-manager with Decabill PAT scope catalog.
 * Registered lazily by the app module (only when AUTHENTICATION_METHOD=saml) because it validates SAML settings.
 */
export function createBillingSamlAuthModule(registrations?: RegistrationSet) {
  return SamlAuthModule.register({
    patScopeCatalog: billingPatScopes(registrations),
    jwtAudience: BILLING_JWT_AUDIENCE,
  });
}
