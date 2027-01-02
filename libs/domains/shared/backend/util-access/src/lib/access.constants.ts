/** Metadata of {@link Public} and of {@link ServiceAccess} with its own check. All sign-in guards let such a route pass. */
export const IS_PUBLIC_KEY = 'isPublic';

/** Metadata with the {@link DeclaredAccess} of a route or live connection. */
export const ACCESS_KEY = 'access';

/** Metadata of `@UsersRoles`. */
export const USERS_ROLES_KEY = 'users.roles';

/** Metadata of `@RequireScopes`. */
export const REQUIRE_SCOPES_KEY = 'identity.require_scopes';

/** Metadata of `@RequireInteractiveSession`. */
export const REQUIRE_PASSWORD_SESSION_KEY = 'identity.require_password_session';
