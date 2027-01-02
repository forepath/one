import { OidcAuthModule, SamlAuthModule, UsersAuthModule } from '@forepath/identity/backend';
import type { DynamicModule } from '@nestjs/common';

/** `aud` of the tokens that Decabill signs (`JWT_AUDIENCE` overrides it), so tokens of Agenstra are refused. */
const BILLING_JWT_AUDIENCE = 'decabill';

/** Sign-in with accounts of Decabill. `scopes` are all permissions that access tokens can have. */
export function createBillingUsersAuthModule(scopes: readonly string[]): DynamicModule {
  return UsersAuthModule.register({ patScopeCatalog: scopes, jwtAudience: BILLING_JWT_AUDIENCE });
}

/** Sign-in with OpenID Connect, and access tokens. Only created when it is used, because it reads `JWT_SECRET`. */
export function createBillingOidcAuthModule(scopes: readonly string[]): DynamicModule {
  return OidcAuthModule.register({ patScopeCatalog: scopes, jwtAudience: BILLING_JWT_AUDIENCE });
}

/** Sign-in with SAML. Only created when it is used, because it checks the settings for SAML. */
export function createBillingSamlAuthModule(scopes: readonly string[]): DynamicModule {
  return SamlAuthModule.register({ patScopeCatalog: scopes, jwtAudience: BILLING_JWT_AUDIENCE });
}
