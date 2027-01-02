import { applyDecorators, SetMetadata } from '@nestjs/common';

import {
  ACCESS_KEY,
  IS_PUBLIC_KEY,
  REQUIRE_PASSWORD_SESSION_KEY,
  REQUIRE_SCOPES_KEY,
  USERS_ROLES_KEY,
} from './access.constants';
import type { UserRole } from './user-role.types';
import type { DeclaredAccess, LiveConnectionAccess, OpenAccess } from './access.types';

const declare = (access: DeclaredAccess) => SetMetadata(ACCESS_KEY, access);

/** Open to everyone, without sign-in. Says why, and what protects the route instead. */
export const Public = (open: OpenAccess) =>
  applyDecorators(SetMetadata(IS_PUBLIC_KEY, true), declare({ kind: 'public', ...open }));

/**
 * Open to every signed-in user. The guards cannot know who owns a record, so the service has to check that.
 * Not needed next to `@UsersRoles` and `@RequireInteractiveSession`, which already say who the route is for.
 */
export const SignedIn = () => declare({ kind: 'signedIn' });

/**
 * For another of our backends, or for a server that proves who it is. Without `checkedBy`, the sign-in guards check the
 * sender. With it, they let the request pass, and the route checks the sender itself.
 */
export const ServiceAccess = (checkedBy?: string) =>
  checkedBy
    ? applyDecorators(
        SetMetadata(IS_PUBLIC_KEY, true),
        declare({ kind: 'service', reason: 'The sender has no user account', protectedBy: checkedBy }),
      )
    : declare({ kind: 'service' });

/** Says who may open a live connection, and which permission each message needs. */
export const LiveConnection = (access: LiveConnectionAccess) => SetMetadata(ACCESS_KEY, access);

/**
 * Require the listed PAT scopes when the JWT was issued via personal access token.
 * Interactive console sessions (`amr` not including `pat`) always pass.
 */
export const RequireScopes = (...scopes: string[]) => SetMetadata(REQUIRE_SCOPES_KEY, scopes);

/**
 * Restrict the route to interactive console sessions (password JWT, OIDC or SAML session).
 * Rejects machine JWTs with `amr: pat`. Used for PAT CRUD so tokens cannot mint or revoke tokens.
 *
 * Interactive sessions carry `amr` `pwd`, `oidc` or `saml`; PatScopesGuard treats anything without `pat` as interactive.
 */
export const RequireInteractiveSession = () => SetMetadata(REQUIRE_PASSWORD_SESSION_KEY, true);

/**
 * @deprecated Prefer {@link RequireInteractiveSession}. Same metadata key — kept for existing call sites.
 */
export const RequirePasswordSession = RequireInteractiveSession;

/** Roles that may use the route, checked against the account of the caller: `@UsersRoles(UserRole.ADMIN)`. */
export const UsersRoles = (...roles: UserRole[]) => SetMetadata(USERS_ROLES_KEY, roles);
