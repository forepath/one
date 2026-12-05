import { Route } from '@angular/router';
import {
  adminClearTotp$,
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
  updatePersonalAccessToken$,
  updateUser$,
} from '@forepath/identity/frontend';
import { provideFpcControlSize } from '@forepath/shared/frontend/ui-components';
import { buildPageTitle } from '@forepath/shared/frontend/util-configuration';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { IdentityAppAuthorizeComponent } from './app-authorize/app-authorize.component';
import { IdentityAppManagerComponent } from './app-manager/app-manager.component';
import { IdentityAuthorizedAppsComponent } from './authorized-apps/authorized-apps.component';
import { IdentityConfirmEmailComponent } from './confirm-email/confirm-email.component';
import { adminOnlyGuard } from './guards/admin-only.guard';
import { adminGuard } from './guards/admin.guard';
import { appAuthorizeGuard } from './guards/app-authorize.guard';
import { authGuard } from './guards/auth.guard';
import { loginGuard } from './guards/login.guard';
import { patUiGuard } from './guards/pat-ui.guard';
import { signupDisabledGuard } from './guards/signup-disabled.guard';
import { IdentityLoginComponent } from './login/login.component';
import { IdentityLogin2faComponent } from './login-2fa/login-2fa.component';
import { IdentityRegisterComponent } from './register/register.component';
import { IdentityRequestPasswordResetComponent } from './request-password-reset/request-password-reset.component';
import { IdentityRequestPasswordResetConfirmationComponent } from './request-password-reset-confirmation/request-password-reset-confirmation.component';
import { IdentityResetPasswordComponent } from './reset-password/reset-password.component';
import { IdentitySamlCallbackComponent } from './saml-callback/saml-callback.component';
import { IdentitySecuritySettingsComponent } from './settings/security/security-settings.component';
import { IdentityTokenManagerComponent } from './token-manager/token-manager.component';
import { IdentityUserManagerComponent } from './user-manager/user-manager.component';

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
    component: IdentityLoginComponent,
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-loginPage:Login`),
  },
  {
    // SAML: the API redirects here with a one-time code after validating the assertion (no guard: the session is
    // only established by this page).
    path: 'login/saml/callback',
    component: IdentitySamlCallbackComponent,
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
    component: IdentityLogin2faComponent,
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-login2faPage:Two-Factor Authentication`),
  },
  {
    path: 'register',
    component: IdentityRegisterComponent,
    canActivate: [signupDisabledGuard, loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-registerPage:Register`),
  },
  {
    path: 'request-password-reset',
    component: IdentityRequestPasswordResetComponent,
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-requestPasswordResetPage:Request Password Reset`),
  },
  {
    path: 'request-password-reset-confirmation',
    component: IdentityRequestPasswordResetConfirmationComponent,
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () =>
      buildPageTitle($localize`:@@featureAuth-requestPasswordResetConfirmationPage:Password Reset Requested`),
  },
  {
    path: 'reset-password',
    component: IdentityResetPasswordComponent,
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-resetPasswordPage:Reset Password`),
  },
  {
    path: 'confirm-email',
    component: IdentityConfirmEmailComponent,
    canActivate: [loginGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-confirmEmailPage:Confirm Email`),
  },
  {
    path: 'users',
    canActivate: [authGuard, adminGuard],
    component: IdentityUserManagerComponent,
    title: () => buildPageTitle($localize`:@@featureAuth-usersPage:User management`),
  },
  {
    path: 'apps',
    canActivate: [authGuard, adminOnlyGuard, patUiGuard],
    component: IdentityAppManagerComponent,
    title: () => buildPageTitle($localize`:@@featureAuth-appsPage:Apps`),
  },
  {
    path: 'settings/apps',
    canActivate: [authGuard, patUiGuard],
    component: IdentityAuthorizedAppsComponent,
    title: () => buildPageTitle($localize`:@@featureAuth-authorizedAppsPage:Authorized apps`),
  },
  {
    // GitHub-style grant page apps send users to (`/authorize?app_id=…&state=…`). Login first when needed.
    path: 'authorize',
    component: IdentityAppAuthorizeComponent,
    canActivate: [appAuthorizeGuard],
    providers: PUBLIC_UI_PROVIDERS,
    title: () => buildPageTitle($localize`:@@featureAuth-authorizeAppPage:Authorize app`),
  },
  {
    path: 'settings/tokens',
    canActivate: [authGuard, patUiGuard],
    component: IdentityTokenManagerComponent,
    title: () => buildPageTitle($localize`:@@featureAuth-tokensPage:Personal access tokens`),
  },
  {
    path: 'settings/security',
    canActivate: [authGuard],
    component: IdentitySecuritySettingsComponent,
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
  provideState('authentication', authenticationReducer),
  provideState('personalAccessTokens', personalAccessTokensReducer),
  provideState('identityApps', identityAppsReducer),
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
    reloadTwoFactorStatusAfterMutation$,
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
  }),
];
