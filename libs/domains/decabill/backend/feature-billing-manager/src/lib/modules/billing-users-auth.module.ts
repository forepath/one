import { UsersAuthModule } from '@forepath/identity/backend';

import { BILLING_PAT_SCOPES } from '../auth/billing-pat.scopes';

import { BILLING_JWT_AUDIENCE } from './billing-jwt-audience';

/**
 * Users-mode auth for billing-manager with Decabill PAT scope catalog.
 */
export const BillingUsersAuthModule = UsersAuthModule.register({
  patScopeCatalog: BILLING_PAT_SCOPES,
  jwtAudience: BILLING_JWT_AUDIENCE,
});
