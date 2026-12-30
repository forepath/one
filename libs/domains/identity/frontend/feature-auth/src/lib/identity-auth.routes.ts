import { Route } from '@angular/router';
import {
  backupCodesSetupRedirect$,
  adminClearTotp$,
  adminClearWebAuthn$,
  addWebAuthnCredential$,
  loadWebAuthnCredentials$,
  removeWebAuthnCredential$,
  renameWebAuthnCredential$,
  appSessionEnded$,
  AuthenticationFacade,
  authenticationReducer,
  changePassword$,
  checkAuthentication$,
  confirmEmail$,
  confirmEmailSuccessRedirect$,
  confirmTotp$,
  createIdentityApp$,
  createPersonalAccessToken$,
  createUser$,
  deleteIdentityApp$,
  deleteUser$,
  disableEmail2fa$,
  disableTotp$,
  enableEmail2fa$,
  IdentityAppsFacade,
  identityAppsReducer,
  loadIdentityAppGrants$,
  loadMcpActivity$,
  loadMcpOperations$,
  loadMcpSettings$,
  loadIdentityApps$,
  loadOwnAppGrants$,
  loadPersonalAccessTokens$,
  loadPersonalAccessTokenScopes$,
  loadTwoFactorStatus$,
  loadUsers$,
  loadUsersBatch$,
  lockUser$,
  login$,
  loginEmailNotConfirmedRedirect$,
  loginSuccessRedirect$,
  loginTwoFactorRequiredRedirect$,
  logout$,
  logoutSuccessRedirect$,
  mcpAdminReducer,
  McpAdminFacade,
  PersonalAccessTokensFacade,
  personalAccessTokensReducer,
  register$,
  registerSuccessRedirect$,
  reloadTwoFactorStatusAfterMutation$,
  requestPasswordReset$,
  requestPasswordResetSuccessRedirect$,
  resetPassword$,
  resetPasswordSuccessRedirect$,
  revokeAllIdentityAppGrants$,
  revokeIdentityAppGrant$,
  revokeOwnAppGrant$,
  revokePersonalAccessToken$,
  rotateIdentityAppSecret$,
  setupTotp$,
  unlockUser$,
  confirmUserEmail$,
  updateIdentityApp$,
  updateMcpSettings$,
  updatePersonalAccessToken$,
  updateUser$,
} from '@forepath/identity/frontend';
import { provideFpcControlSize } from '@forepath/shared/frontend/ui-components';
import { buildPageTitle } from '@forepath/shared/frontend/util-configuration';
import { INDEXABLE_ROUTE_DATA } from '@forepath/shared/frontend/util-meta';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { adminOnlyGuard } from './guards/admin-only.guard';
import { adminGuard } from './guards/admin.guard';
import { appAuthorizeGuard } from './guards/app-authorize.guard';
import { authGuard } from './guards/auth.guard';
import { loginGuard } from './guards/login.guard';
import { patUiGuard } from './guards/pat-ui.guard';
import { signupDisabledGuard } from './guards/signup-disabled.guard';

/**
 * Identity auth routes for use in consuming applications.
 * These routes provide login, registration, password reset, email confirmation,
 * and user management functionality.
 *
 * The consuming application must provide:
 * - `IDENTITY_AUTH_ENVIRONMENT` token with `IdentityAuthEnvironment` value
 *
 * @example
 * ```typescript
 * import { identityAuthRoutes } from '@forepath/identity/frontend';
 *
 * const appRoutes: Route[] = [
 *   {
 *     path: '',
 *     children: [
 *       ...identityAuthRoutes,
 *       // ... other app routes
 *     ],
 *   },
 * ];
 * ```
 */
/** Sign-in / registration / reset pages are public: regular-size buttons and fields, not the console's dense `sm`. */
const PUBLIC_UI_PROVIDERS = [provideFpcControlSize('md')];

export const identityAuthRoutes: Route[] = [
  {
    path: 'login',
    loadComponent: () => import('./login/login.component').then((m) => m.IdentityLoginComponent),
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    // Public entry points: indexable (every other console page is noindex, see provideConsoleCanonicalUrl).
    data: INDEXABLE_ROUTE_DATA,
    title: () => buildPageTitle($localize`:@@featureAuth-loginPage:Login`),
  },
  {
    // SAML: the API redirects here with a one-time code after validating the assertion (no guard: the session is
    // only established by this page).
    path: 'login/saml/callback',
    loadComponent: () => import('./saml-callback/saml-callback.component').then((m) => m.IdentitySamlCallbackComponent),
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-samlCallbackPage:Signing in`),
  },
  {
    // OIDC: the callback is completed by the app initializer (provideOidc) before routing; this only catches stale
    // or replayed callback URLs.
    path: 'login/oidc/callback',
    redirectTo: 'login',
  },
  {
    path: 'login-2fa',
    loadComponent: () => import('./login-2fa/login-2fa.component').then((m) => m.IdentityLogin2faComponent),
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-login2faPage:Two-Factor Authentication`),
  },
  {
    path: 'register',
    loadComponent: () => import('./register/register.component').then((m) => m.IdentityRegisterComponent),
    canActivate: [signupDisabledGuard, loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    // Public entry points: indexable (every other console page is noindex, see provideConsoleCanonicalUrl).
    data: INDEXABLE_ROUTE_DATA,
    title: () => buildPageTitle($localize`:@@featureAuth-registerPage:Register`),
  },
  {
    path: 'request-password-reset',
    loadComponent: () =>
      import('./request-password-reset/request-password-reset.component').then(
        (m) => m.IdentityRequestPasswordResetComponent,
      ),
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-requestPasswordResetPage:Request Password Reset`),
  },
  {
    path: 'request-password-reset-confirmation',
    loadComponent: () =>
      import('./request-password-reset-confirmation/request-password-reset-confirmation.component').then(
        (m) => m.IdentityRequestPasswordResetConfirmationComponent,
      ),
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () =>
      buildPageTitle($localize`:@@featureAuth-requestPasswordResetConfirmationPage:Password Reset Requested`),
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./reset-password/reset-password.component').then((m) => m.IdentityResetPasswordComponent),
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-resetPasswordPage:Reset Password`),
  },
  {
    path: 'confirm-email',
    loadComponent: () => import('./confirm-email/confirm-email.component').then((m) => m.IdentityConfirmEmailComponent),
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-confirmEmailPage:Confirm Email`),
  },
  {
    path: 'users',
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./user-manager/user-manager.component').then((m) => m.IdentityUserManagerComponent),
    title: () => buildPageTitle($localize`:@@featureAuth-usersPage:User management`),
  },
  {
    path: 'apps',
    canActivate: [authGuard, adminOnlyGuard, patUiGuard],
    loadComponent: () => import('./app-manager/app-manager.component').then((m) => m.IdentityAppManagerComponent),
    title: () => buildPageTitle($localize`:@@featureAuth-appsPage:Apps`),
  },
  {
    path: 'mcp',
    canActivate: [authGuard, adminOnlyGuard],
    loadComponent: () => import('./mcp-manager/mcp-manager.component').then((m) => m.IdentityMcpManagerComponent),
    title: () => buildPageTitle($localize`:@@featureAuth-mcpPage:MCP server`),
  },
  {
    path: 'settings/apps',
    canActivate: [authGuard, patUiGuard],
    loadComponent: () =>
      import('./authorized-apps/authorized-apps.component').then((m) => m.IdentityAuthorizedAppsComponent),
    title: () => buildPageTitle($localize`:@@featureAuth-authorizedAppsPage:Authorized apps`),
  },
  {
    // GitHub-style grant page apps send users to (`/authorize?app_id=…&state=…`). Login first when needed.
    path: 'authorize',
    loadComponent: () => import('./app-authorize/app-authorize.component').then((m) => m.IdentityAppAuthorizeComponent),
    canActivate: [appAuthorizeGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-authorizeAppPage:Authorize app`),
  },
  {
    path: 'settings/tokens',
    canActivate: [authGuard, patUiGuard],
    loadComponent: () => import('./token-manager/token-manager.component').then((m) => m.IdentityTokenManagerComponent),
    title: () => buildPageTitle($localize`:@@featureAuth-tokensPage:Personal access tokens`),
  },
  {
    // Backup codes right after the first sign-in when 2FA is enforced (see `backupCodesSetupRedirect$`).
    path: 'backup-codes',
    canActivate: [authGuard],
    providers: PUBLIC_UI_PROVIDERS,
    loadComponent: () =>
      import('./backup-codes/backup-codes-setup/backup-codes-setup.component').then(
        (m) => m.IdentityBackupCodesSetupComponent,
      ),
    title: () => buildPageTitle($localize`:@@featureAuth-backupCodesPage:Backup codes`),
  },
  {
    path: 'settings/security',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./settings/security/security-settings/security-settings.component').then(
        (m) => m.IdentitySecuritySettingsComponent,
      ),
    title: () => buildPageTitle($localize`:@@featureAuth-securityPage:Security settings`),
  },
];

/**
 * NgRx providers for identity authentication state.
 * Include these in the route providers of the parent route
 * that contains the identity auth routes.
 *
 * @example
 * ```typescript
 * import { identityAuthRoutes, identityAuthProviders } from '@forepath/identity/frontend';
 *
 * const appRoutes: Route[] = [
 *   {
 *     path: '',
 *     children: [
 *       ...identityAuthRoutes,
 *       // ... other app routes
 *     ],
 *     providers: [
 *       ...identityAuthProviders,
 *       // ... other providers
 *     ],
 *   },
 * ];
 * ```
 */
export const identityAuthProviders = [
  AuthenticationFacade,
  PersonalAccessTokensFacade,
  IdentityAppsFacade,
  McpAdminFacade,
  provideState('authentication', authenticationReducer),
  provideState('personalAccessTokens', personalAccessTokensReducer),
  provideState('identityApps', identityAppsReducer),
  provideState('mcpAdmin', mcpAdminReducer),
  provideEffects({
    login$,
    loginSuccessRedirect$,
    loginEmailNotConfirmedRedirect$,
    loginTwoFactorRequiredRedirect$,
    register$,
    registerSuccessRedirect$,
    confirmEmail$,
    confirmEmailSuccessRedirect$,
    requestPasswordReset$,
    requestPasswordResetSuccessRedirect$,
    resetPassword$,
    resetPasswordSuccessRedirect$,
    logout$,
    logoutSuccessRedirect$,
    appSessionEnded$,
    checkAuthentication$,
    changePassword$,
    loadUsers$,
    loadUsersBatch$,
    createUser$,
    updateUser$,
    deleteUser$,
    lockUser$,
    unlockUser$,
    confirmUserEmail$,
    loadTwoFactorStatus$,
    enableEmail2fa$,
    disableEmail2fa$,
    setupTotp$,
    confirmTotp$,
    disableTotp$,
    adminClearTotp$,
    loadWebAuthnCredentials$,
    addWebAuthnCredential$,
    renameWebAuthnCredential$,
    removeWebAuthnCredential$,
    adminClearWebAuthn$,
    reloadTwoFactorStatusAfterMutation$,
    backupCodesSetupRedirect$,
    loadPersonalAccessTokens$,
    loadPersonalAccessTokenScopes$,
    createPersonalAccessToken$,
    updatePersonalAccessToken$,
    revokePersonalAccessToken$,
    loadIdentityApps$,
    createIdentityApp$,
    updateIdentityApp$,
    rotateIdentityAppSecret$,
    deleteIdentityApp$,
    loadIdentityAppGrants$,
    revokeIdentityAppGrant$,
    revokeAllIdentityAppGrants$,
    loadOwnAppGrants$,
    revokeOwnAppGrant$,
    loadMcpSettings$,
    updateMcpSettings$,
    loadMcpOperations$,
    loadMcpActivity$,
  }),
];
