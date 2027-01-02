import { inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  loadAdminBackorders$,
  loadAdminBackordersSummary$,
  reloadAdminBackordersAfterMutation$,
  mutateAdminBackorder$,
  AdminSubscriptionsFacade,
  BackordersFacade,
  ServiceDetailFacade,
  SubscriptionConfigChangeFacade,
  SubscriptionMetersFacade,
  SubscriptionServerInfoFacade,
  SubscriptionsFacade,
  adminBackordersReducer,
  adminCancelSubscription$,
  adminConfirmSubscription$,
  adminDeclineSubscription$,
  adminInstantCancelSubscription$,
  adminResumeSubscription$,
  adminSubscriptionsReducer,
  adminWithdrawSubscription$,
  backordersReducer,
  cancelBackorder$,
  cancelSubscription$,
  clearServiceDetail$,
  createMeterEntry$,
  createSubscription$,
  deleteMeterEntry$,
  enterServiceDetail$,
  loadAdminSubscriptions$,
  loadBackorders$,
  loadConfigChangeEligibility$,
  loadMeterEntries$,
  loadOverviewServerInfo$,
  loadServiceDetail$,
  loadServiceDetailHistory$,
  loadSubscription$,
  loadSubscriptionMeters$,
  loadSubscriptions$,
  loadSubscriptionsSummary$,
  previewConfigChange$,
  reloadMeterEntriesAfterMutation$,
  reloadProvisioningAfterOrder$,
  reloadServiceDetailHistoryOnFilters$,
  reloadServiceDetailHistoryOnMeterPush$,
  reloadSubscriptionsSummaryAfterMutation$,
  restartServer$,
  restoreServiceDetailMetersSubscription$,
  resumeSubscription$,
  retryBackorder$,
  serverActionFailureToast$,
  serviceDetailReducer,
  startServer$,
  stopServer$,
  submitConfigChange$,
  subscriptionConfigChangeReducer,
  subscriptionMetersReducer,
  subscriptionServerInfoReducer,
  subscriptionsReducer,
  updateMeterEntry$,
  updateServiceDetailDisplayName$,
  withdrawSubscription$,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { billingAdminGuard } from '../guards/billing-admin.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `subscriptions` adds to the console: subscriptions. */
export function createSubscriptionsParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'subscriptions',
        canActivate: [authGuard],
        children: [
          // The plans list moved to the Orders page. An absolute string redirect would drop the query parameters, so a
          // function carries them over (?profile=true, ?order=true, ?autoBilling=… from older links and e-mails).
          {
            path: '',
            pathMatch: 'full',
            redirectTo: ({ queryParams, fragment }) =>
              inject(Router).createUrlTree(['/orders/subscriptions'], {
                queryParams,
                fragment: fragment ?? undefined,
              }),
          },
          {
            path: ':subscriptionId/services/:itemId',
            children: [
              { path: '', pathMatch: 'full', redirectTo: 'details' },
              {
                path: ':tab',
                loadComponent: () =>
                  import('../service-detail-page/service-detail-route/service-detail-route.component').then(
                    (m) => m.ServiceDetailRouteComponent,
                  ),
                data: { serviceViewMode: 'customer' },
                title: () => buildPageTitle($localize`:@@featureContainer-serviceDetailPage:Service`),
              },
            ],
          },
        ],
      },
    ],
    adminPages: [
      {
        path: 'subscriptions',
        canActivate: [authGuard, billingAdminGuard],
        children: [
          {
            path: '',
            loadComponent: () =>
              import('../admin-subscriptions-page/admin-subscriptions-page.component').then(
                (m) => m.AdminSubscriptionsPageComponent,
              ),
            title: () => buildPageTitle($localize`:@@featureContainer-adminSubscriptionsPage:Subscriptions`),
          },
          {
            path: ':subscriptionId/services/:itemId',
            children: [
              { path: '', pathMatch: 'full', redirectTo: 'details' },
              {
                path: ':tab',
                loadComponent: () =>
                  import('../service-detail-page/service-detail-route/service-detail-route.component').then(
                    (m) => m.ServiceDetailRouteComponent,
                  ),
                data: { serviceViewMode: 'admin' },
                title: () => buildPageTitle($localize`:@@featureContainer-adminServiceDetailPage:Service`),
              },
            ],
          },
        ],
      },
      {
        path: 'backorders',
        canActivate: [authGuard, billingAdminGuard],
        loadComponent: () =>
          import('../admin-backorders-page/admin-backorders-page.component').then(
            (m) => m.AdminBackordersPageComponent,
          ),
        title: () => buildPageTitle($localize`:@@featureContainer-adminBackordersPage:Backorders`),
      },
    ],
    providers: [
      SubscriptionsFacade,
      provideState('subscriptions', subscriptionsReducer),
      SubscriptionConfigChangeFacade,
      provideState('subscriptionConfigChange', subscriptionConfigChangeReducer),
      SubscriptionMetersFacade,
      provideState('subscriptionMeters', subscriptionMetersReducer),
      ServiceDetailFacade,
      provideState('serviceDetail', serviceDetailReducer),
      AdminSubscriptionsFacade,
      provideState('adminSubscriptions', adminSubscriptionsReducer),
      provideState('adminBackorders', adminBackordersReducer),
      BackordersFacade,
      provideState('backorders', backordersReducer),
      SubscriptionServerInfoFacade,
      provideState('subscriptionServerInfo', subscriptionServerInfoReducer),
    ],
    effects: {
      loadSubscriptions$,
      loadSubscriptionsSummary$,
      reloadSubscriptionsSummaryAfterMutation$,
      loadSubscription$,
      createSubscription$,
      cancelSubscription$,
      withdrawSubscription$,
      resumeSubscription$,
      loadConfigChangeEligibility$,
      previewConfigChange$,
      submitConfigChange$,
      loadSubscriptionMeters$,
      loadMeterEntries$,
      reloadMeterEntriesAfterMutation$,
      createMeterEntry$,
      updateMeterEntry$,
      deleteMeterEntry$,
      enterServiceDetail$,
      loadServiceDetail$,
      loadServiceDetailHistory$,
      reloadServiceDetailHistoryOnFilters$,
      reloadServiceDetailHistoryOnMeterPush$,
      updateServiceDetailDisplayName$,
      clearServiceDetail$,
      restoreServiceDetailMetersSubscription$,
      loadBackorders$,
      retryBackorder$,
      cancelBackorder$,
      loadOverviewServerInfo$,
      reloadProvisioningAfterOrder$,
      startServer$,
      stopServer$,
      restartServer$,
      serverActionFailureToast$,
      loadAdminSubscriptions$,
      adminCancelSubscription$,
      adminWithdrawSubscription$,
      adminInstantCancelSubscription$,
      adminResumeSubscription$,
      adminConfirmSubscription$,
      adminDeclineSubscription$,
      loadAdminBackorders$,
      loadAdminBackordersSummary$,
      reloadAdminBackordersAfterMutation$,
      mutateAdminBackorder$,
    },
  };
}
