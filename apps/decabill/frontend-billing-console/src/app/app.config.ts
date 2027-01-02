import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import {
  ApplicationConfig,
  EnvironmentInjector,
  inject,
  provideZoneChangeDetection,
  runInInjectionContext,
} from '@angular/core';
import { PreloadAllModules, provideRouter, type Route, withPreloading, withRouterConfig } from '@angular/router';
import {
  getBillingTenantInterceptor,
  resolveBillingTenantId,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  Environment,
  ENVIRONMENT,
  environment,
  provideLocale,
  resolveApiWebsocketUrl,
} from '@forepath/decabill/frontend/util-configuration';
import {
  createSocketAuthOption,
  getAuthInterceptor,
  getUsersSessionInvalidationInterceptor,
  OidcAuthService,
  resolveAuthorizationHeader$,
} from '@forepath/identity/frontend';
import { IDENTITY_AUTH_ENVIRONMENT, LOGIN_SUCCESS_REDIRECT_TARGET, provideOidc } from '@forepath/identity/frontend';
import { PACKAGES_ENVIRONMENT } from '@forepath/packages-console';
import { QUEUES_ENVIRONMENT } from '@forepath/queues-console';
import {
  ACTION_CENTER_ENVIRONMENT,
  ACTION_CENTER_SOCKET_AUTH,
} from '@forepath/shared/frontend/data-access-action-center';
import {
  NOTIFICATION_CENTER_ENVIRONMENT,
  NOTIFICATION_CENTER_SOCKET_AUTH,
} from '@forepath/shared/frontend/data-access-notification-center';
import { NOTIFICATION_ADMIN_ENVIRONMENT } from '@forepath/shared/frontend/data-access-notifications';
import { SETTINGS_ADMIN_ENVIRONMENT } from '@forepath/shared/frontend/data-access-settings';
import { UPDATES_ADMIN_ENVIRONMENT } from '@forepath/shared/frontend/data-access-updates';
import { provideNotificationCenter } from '@forepath/shared/frontend/feature-notification-center';
import {
  provideFpcDataTableLabels,
  provideFpcCheckPickerLabels,
  provideFpcCollapsibleCardLabels,
  provideFpcListEditorLabels,
  provideFpcListToolbarLabels,
  provideFpcStepStripLabels,
  provideFpcScrollChevronsLabels,
  provideFpcControlSize,
  provideFpcDensity,
  provideFpcOverlayPortal,
  provideFpcConflictDialogLabels,
} from '@forepath/shared/frontend/ui-components';
import type { BaseEnvironment } from '@forepath/shared/frontend/util-configuration';
import { createCookieConsentConfig } from '@forepath/shared/frontend/util-cookie-consent';
import { LIVE_ENVIRONMENT, type LiveEnvironment } from '@forepath/shared/frontend/util-live';
import { provideConsoleCanonicalUrl } from '@forepath/shared/frontend/util-meta';
import { provideStore } from '@ngrx/store';
import { provideStoreDevtools } from '@ngrx/store-devtools';
import { provideNgcCookieConsent } from 'ngx-cookieconsent';
import { map } from 'rxjs';

const loadRoutes = (): Promise<Route[]> => {
  const injector = inject(EnvironmentInjector);

  return import('./app.routes').then(({ loadAppRoutes }) => runInInjectionContext(injector, loadAppRoutes));
};

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    // Modals / context menus / `appendTo="body"` dropdowns render at <body> level (z-index scale).
    provideFpcOverlayPortal(),
    provideFpcDensity(),
    // Dense UI behind the auth guard (buttons, fields, labels); public routes (sign-in, registration, public
    // withdrawal) set `md`.
    provideFpcControlSize('sm'),
    // Data tables (3.38 D1–D4): localized once; a table's own `labels` still win.
    provideFpcDataTableLabels({
      search: $localize`:@@fpcDataTable-search:Search`,
      filters: $localize`:@@fpcDataTable-filters:Filters`,
      views: $localize`:@@fpcDataTable-views:Views`,
      saveView: $localize`:@@fpcDataTable-saveView:Save current view…`,
      deleteView: $localize`:@@fpcDataTable-deleteView:Delete view`,
      noViews: $localize`:@@fpcDataTable-noViews:No saved views`,
      columns: $localize`:@@fpcDataTable-columns:Columns`,
      refresh: $localize`:@@fpcDataTable-refresh:Refresh`,
      selectAll: $localize`:@@fpcDataTable-selectAll:Select all`,
      selectRow: $localize`:@@fpcDataTable-selectRow:Select row`,
      selected: $localize`:@@fpcDataTable-selected:{count} selected`,
      clearSelection: $localize`:@@fpcDataTable-clearSelection:Clear selection`,
      more: $localize`:@@fpcDataTable-more:More`,
      empty: $localize`:@@fpcDataTable-empty:Nothing to show`,
      noMatches: $localize`:@@fpcDataTable-noMatches:No matches`,
      noMatchesHint: $localize`:@@fpcDataTable-noMatchesHint:Nothing matches the search or filters.`,
      rowActions: $localize`:@@fpcDataTable-rowActions:Row actions`,
      sortAscending: $localize`:@@fpcDataTable-sortAscending:Sorted ascending`,
      sortDescending: $localize`:@@fpcDataTable-sortDescending:Sorted descending`,
      changed: $localize`:@@fpcDataTable-changed:Changed in the draft`,
      state: $localize`:@@fpcDataTable-state:State`,
      pagination: $localize`:@@fpcDataTable-pagination:Pagination`,
      previousPage: $localize`:@@fpcDataTable-previousPage:Previous page`,
      nextPage: $localize`:@@fpcDataTable-nextPage:Next page`,
      pageSize: $localize`:@@fpcDataTable-pageSize:Rows per page`,
      range: $localize`:@@fpcDataTable-range:{from}–{to} of {total}`,
      rangeOpen: $localize`:@@fpcDataTable-rangeOpen:{from}–{to}`,
      loadingMore: $localize`:@@fpcDataTable-loadingMore:Loading more…`,
      collapseGroup: $localize`:@@fpcDataTable-collapseGroup:Collapse group`,
      expandGroup: $localize`:@@fpcDataTable-expandGroup:Expand group`,
      previousColumns: $localize`:@@fpcDataTable-previousColumns:Previous columns`,
      nextColumns: $localize`:@@fpcDataTable-nextColumns:Next columns`,
    }),
    // List toolbar strip (search + filter drawer, 3.38 R12): localized once for every list.
    provideFpcScrollChevronsLabels({
      previous: $localize`:@@fpcScrollChevrons-previous:Scroll left`,
      next: $localize`:@@fpcScrollChevrons-next:Scroll right`,
    }),
    provideFpcStepStripLabels({
      previous: $localize`:@@fpcStepStrip-previous:Earlier steps`,
      next: $localize`:@@fpcStepStrip-next:Later steps`,
    }),
    provideFpcCheckPickerLabels({
      searchPlaceholder: $localize`:@@fpcCheckPicker-searchPlaceholder:Search`,
      noMatches: $localize`:@@fpcCheckPicker-noMatches:No entries match your search`,
      selectAll: $localize`:@@fpcCheckPicker-selectAll:Select all shown entries`,
      selectedCount: (selected: number, total: number) =>
        $localize`:@@fpcCheckPicker-selectedCount:${selected}:selected: of ${total}:total: selected`,
    }),
    provideFpcListEditorLabels({
      add: $localize`:@@fpcListEditor-add:Add`,
      remove: $localize`:@@fpcListEditor-remove:Remove {label}`,
      moveUp: $localize`:@@fpcListEditor-moveUp:Move {label} up`,
      moveDown: $localize`:@@fpcListEditor-moveDown:Move {label} down`,
      empty: $localize`:@@fpcListEditor-empty:No entries yet.`,
      added: $localize`:@@fpcListEditor-added:{label} added`,
      removed: $localize`:@@fpcListEditor-removed:{label} removed`,
      moved: $localize`:@@fpcListEditor-moved:{label} moved`,
    }),
    provideFpcCollapsibleCardLabels({
      show: $localize`:@@fpcCollapsibleCard-show:Show`,
      hide: $localize`:@@fpcCollapsibleCard-hide:Hide`,
    }),
    provideFpcListToolbarLabels({
      filters: $localize`:@@fpcListToolbar-filters:Filters`,
      clearAll: $localize`:@@fpcListToolbar-clearAll:Clear all`,
      activeFilters: $localize`:@@fpcListToolbar-activeFilters:Active filters`,
      removeFilter: $localize`:@@fpcListToolbar-removeFilter:Remove filter`,
    }),
    // Wire identity injection tokens to framework's environment and locale service.
    // IDENTITY_AUTH_ENVIRONMENT maps the full Environment to the auth-relevant subset.
    {
      provide: IDENTITY_AUTH_ENVIRONMENT,
      useFactory: (env: Environment) => ({
        productName: env.application.productName,
        authLayout: env.authentication.layout,
        apiUrl: env.billing.urls.restApi,
        additionalApiUrls: [],
        authentication: env.authentication.config,
        tenantId: env.billing.tenantId,
        controllerApiUrl: env.billing.urls.restApi,
        termsUrl: env.cookieConsent.urls.terms,
        privacyPolicyUrl: env.cookieConsent.urls.privacyPolicy,
        legalDisclosureUrl: env.cookieConsent.urls.legalDisclosure,
        statusUrl: env.cookieConsent.urls.status,
      }),
      deps: [ENVIRONMENT],
    },
    {
      provide: NOTIFICATION_ADMIN_ENVIRONMENT,
      useFactory: (env: Environment) => ({
        apiUrl: env.billing.urls.restApi,
        webhooksBasePath: 'admin/billing/webhooks',
        applicationId: 'decabill' as const,
        clientFilterEnabled: false,
      }),
      deps: [ENVIRONMENT],
    },
    {
      provide: SETTINGS_ADMIN_ENVIRONMENT,
      useFactory: (env: Environment) => ({
        apiUrl: env.billing.urls.restApi,
        settingsBasePath: 'admin/billing/settings',
      }),
      deps: [ENVIRONMENT],
    },
    {
      provide: PACKAGES_ENVIRONMENT,
      useFactory: (env: Environment) => ({ apiUrl: env.billing.urls.restApi, basePath: 'admin/billing/packages' }),
      deps: [ENVIRONMENT],
    },
    {
      provide: QUEUES_ENVIRONMENT,
      useFactory: (env: Environment) => ({ apiUrl: env.billing.urls.restApi, basePath: 'admin/billing/queues' }),
      deps: [ENVIRONMENT],
    },
    {
      provide: UPDATES_ADMIN_ENVIRONMENT,
      useFactory: (env: Environment) => ({
        apiUrl: env.billing.urls.restApi,
        updatesBasePath: 'admin/billing/updates',
        frontendVersion: env.application.version,
      }),
      deps: [ENVIRONMENT],
    },
    {
      provide: ACTION_CENTER_ENVIRONMENT,
      useFactory: (env: Environment) => ({
        apiUrl: env.billing.urls.restApi,
        basePath: 'admin/billing/action-center',
        websocketUrl: resolveApiWebsocketUrl(env.billing.urls.websocket, 'action-center') ?? '',
        socketHeaders: { 'X-Tenant': resolveBillingTenantId(env) },
        socketAuthExtra: { tenantId: resolveBillingTenantId(env) },
      }),
      deps: [ENVIRONMENT],
    },
    {
      // Resolved on every (re)connect, so the action center socket always carries the current session token.
      provide: ACTION_CENTER_SOCKET_AUTH,
      useFactory: (env: Environment, oidcAuthService: OidcAuthService) => () =>
        resolveAuthorizationHeader$(env.authentication.config, oidcAuthService).pipe(
          map((authorization) =>
            authorization ? createSocketAuthOption(env.authentication.config, authorization) : null,
          ),
        ),
      deps: [ENVIRONMENT, OidcAuthService],
    },
    {
      provide: NOTIFICATION_CENTER_ENVIRONMENT,
      useFactory: (env: Environment) => ({
        apiUrl: env.billing.urls.restApi,
        websocketUrl: resolveApiWebsocketUrl(env.billing.urls.websocket, 'notifications') ?? '',
        socketHeaders: { 'X-Tenant': resolveBillingTenantId(env) },
        socketAuthExtra: { tenantId: resolveBillingTenantId(env) },
      }),
      deps: [ENVIRONMENT],
    },
    {
      // Resolved on every (re)connect, so the notification socket always carries the current session token.
      provide: NOTIFICATION_CENTER_SOCKET_AUTH,
      useFactory: (env: Environment, oidcAuthService: OidcAuthService) => () =>
        resolveAuthorizationHeader$(env.authentication.config, oidcAuthService).pipe(
          map((authorization) =>
            authorization ? createSocketAuthOption(env.authentication.config, authorization) : null,
          ),
        ),
      deps: [ENVIRONMENT, OidcAuthService],
    },
    {
      provide: LIVE_ENVIRONMENT,
      useFactory: (env: Environment, oidcAuthService: OidcAuthService): LiveEnvironment => ({
        url: resolveApiWebsocketUrl(env.billing.urls.websocket, 'live') ?? '',
        headers: { 'X-Tenant': resolveBillingTenantId(env) },
        authExtra: { tenantId: resolveBillingTenantId(env) },
        resolveAuth: () =>
          resolveAuthorizationHeader$(env.authentication.config, oidcAuthService).pipe(
            map((authorization) =>
              authorization ? createSocketAuthOption(env.authentication.config, authorization) : null,
            ),
          ),
      }),
      deps: [ENVIRONMENT, OidcAuthService],
    },
    {
      provide: LOGIN_SUCCESS_REDIRECT_TARGET,
      useValue: ['/'],
    },
    // OIDC sign-in: completes the provider redirect before the first navigation. Registered unconditionally
    // because the runtime config (`/config`) decides the auth method; it is a no-op unless the type is 'oidc'.
    provideOidc(),
    // Provide HTTP client with auth interceptor (API key, OIDC access token, or users / SAML session JWT)
    provideHttpClient(
      withXhr(),
      withInterceptors([getBillingTenantInterceptor(), getAuthInterceptor(), getUsersSessionInvalidationInterceptor()]),
    ),
    // NgRx Store - base store required at root level
    provideStore(),
    // Toasts + notification center (tab-local), available to every feature.
    ...provideNotificationCenter(),
    // NgRx Store DevTools - only enabled in non-production environments
    ...(environment.application.production
      ? []
      : [
          provideStoreDevtools({
            maxAge: 25,
          }),
        ]),
    provideRouter(
      [
        {
          path: '',
          loadChildren: () => loadRoutes(),
        },
        ...(environment.application.production
          ? [
              {
                path: 'de',
                loadChildren: () => loadRoutes(),
              },
              {
                path: 'en',
                loadChildren: () => loadRoutes(),
              },
            ]
          : []),
      ],
      withRouterConfig({ paramsInheritanceStrategy: 'always' }),
      // Pages are lazy (`loadComponent`) so the first route renders without every page and its editors;
      // preloading fetches the rest in the background after that, keeping in-app navigation instant.
      withPreloading(PreloadAllModules),
    ),
    provideLocale(),
    provideFpcConflictDialogLabels({
      title: $localize`:@@conflictDialog-title:Changed in the meantime`,
      text: $localize`:@@conflictDialog-text:Somebody else has changed this entry. Your change has not been saved yet.`,
      field: $localize`:@@conflictDialog-field:Field`,
      mine: $localize`:@@conflictDialog-mine:Your change`,
      current: $localize`:@@conflictDialog-current:Saved now`,
      discard: $localize`:@@conflictDialog-discard:Discard my changes`,
      apply: $localize`:@@conflictDialog-apply:Apply my changes`,
    }),
    // <link rel="canonical"> + robots per route: public sign-in pages indexable, everything else noindex.
    provideConsoleCanonicalUrl(environment.application.production),
  ],
};

/**
 * Completes {@link appConfig} with the environment loaded at runtime. Cookie consent is decided by that
 * environment, the same one `AppComponent` reads, not by the build-time one: the Agenstra and Forepath
 * billing consoles reuse this config with their own environments, which enable the banner.
 */
export function withRuntimeEnvironment(
  config: ApplicationConfig,
  runtimeEnvironment: BaseEnvironment,
): ApplicationConfig {
  return {
    ...config,
    providers: [
      ...config.providers,
      { provide: ENVIRONMENT, useValue: runtimeEnvironment },
      ...(runtimeEnvironment.cookieConsent.enabled
        ? [provideNgcCookieConsent(createCookieConsentConfig(runtimeEnvironment))]
        : []),
    ],
  };
}
