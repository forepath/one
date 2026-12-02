import { getIdentityAuthGuards, OidcAuthModule, SamlAuthModule, UsersAuthModule } from '@forepath/identity/backend';
import { LOADWEAVER_PAT_SCOPES } from '@forepath/loadweaver/backend/feature-control-plane';
import type { DynamicModule, Provider, Type } from '@nestjs/common';

/**
 * Authentication wiring of the control plane, per `AUTHENTICATION_METHOD` (kept apart from
 * `AppModule` so a unit test can compile it for every mode without a database).
 */
export function controlPlaneAuthImports(authMethod: string): Array<Type<unknown> | DynamicModule> {
  // OIDC / SAML modules resolve their settings on registration, so they are only created for their own mode.
  if (authMethod === 'oidc') {
    return [OidcAuthModule.register({ patScopeCatalog: LOADWEAVER_PAT_SCOPES })];
  }

  if (authMethod === 'saml') {
    return [SamlAuthModule.register({ patScopeCatalog: LOADWEAVER_PAT_SCOPES })];
  }

  if (authMethod === 'users') {
    return [UsersAuthModule.register({ patScopeCatalog: LOADWEAVER_PAT_SCOPES })];
  }

  return [];
}

/** Global guard chain (APP_GUARD order matters; see `getIdentityAuthGuards`). */
export function controlPlaneAuthGuards(): Provider[] {
  return getIdentityAuthGuards();
}
