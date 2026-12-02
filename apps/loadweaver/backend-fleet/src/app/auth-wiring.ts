import { getIdentityAuthGuards, OidcAuthModule, SamlAuthModule, UsersAuthModule } from '@forepath/identity/backend';
import { FLEET_PAT_SCOPES } from '@forepath/loadweaver/backend/feature-fleet';
import type { DynamicModule, Provider, Type } from '@nestjs/common';

/**
 * Authentication wiring of the fleet service, per `AUTHENTICATION_METHOD` (kept apart from `AppModule` so a unit
 * test can compile it for every mode without a database). Users sign in once here (3.24).
 */
export function fleetAuthImports(authMethod: string): Array<Type<unknown> | DynamicModule> {
  // OIDC / SAML modules resolve their settings on registration, so they are only created for their own mode.
  if (authMethod === 'oidc') {
    return [OidcAuthModule.register({ patScopeCatalog: FLEET_PAT_SCOPES })];
  }

  if (authMethod === 'saml') {
    return [SamlAuthModule.register({ patScopeCatalog: FLEET_PAT_SCOPES })];
  }

  if (authMethod === 'users') {
    return [UsersAuthModule.register({ patScopeCatalog: FLEET_PAT_SCOPES })];
  }

  return [];
}

/** Global guard chain (APP_GUARD order matters; see `getIdentityAuthGuards`). */
export function fleetAuthGuards(): Provider[] {
  return getIdentityAuthGuards();
}
