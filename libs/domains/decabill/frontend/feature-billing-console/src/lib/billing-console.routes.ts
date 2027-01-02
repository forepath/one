import { inject } from '@angular/core';
import { Route, Router } from '@angular/router';
import {
  AccountingFacade,
  accountingReducer,
  CostCentersFacade,
  costCentersReducer,
  loadCostCenterResource$,
  runCostCenterMutation$,
  reloadCostCenterResources$,
  reloadCostCentersOnTenantChange$,
  VehiclesFacade,
  vehiclesReducer,
  loadVehicleResource$,
  runVehicleMutation$,
  reloadVehicleResources$,
  reloadVehiclesOnTenantChange$,
  loadAccountingResource$,
  runAccountingMutation$,
  reloadAccountingResources$,
  reloadAccountingOnTenantChange$,
  AdminBillingFacade,
  AdminCustomerProfilesFacade,
  AdminSupplierProfilesFacade,
  AdminEmployeeProfilesFacade,
  AdminSupplierInvoiceManagerFacade,
  AdminDatevExportsFacade,
  AdminFileManagerFacade,
  InventoryFacade,
  inventoryReducer,
  loadInventoryWarehouses$,
  loadInventoryCompartments$,
  loadInventoryCompartmentStock$,
  loadInventoryArticles$,
  loadInventoryArticleStock$,
  loadInventoryRequests$,
  loadInventoryLendings$,
  loadInventoryMovements$,
  loadInventorySerialUnits$,
  loadInventorySummary$,
  loadInventoryArticle$,
  reloadInventorySlices$,
  runInventoryMutation$,
  refreshSelectedInventoryArticle$,
  connectInventorySocket$,
  disconnectInventorySocket$,
  reloadInventoryOnLiveChange$,
  AdminInvoiceManagerFacade,
  AdminSubscriptionsFacade,
  BillingCapabilitiesFacade,
  CONTRIBUTOR_NAVIGATION_FEATURE_KEY,
  ContributorNavigationFacade,
  contributorNavigationReducer,
  loadContributorNavigation$,
  CUSTOMER_SERVICES_FEATURE_KEY,
  CustomerServicesFacade,
  customerServicesReducer,
  loadCustomerServices$,
  refreshCustomerServices$,
  refreshCustomerServicesOnChange$,
  refreshContributorNavigationOnServerEvent$,
  AdminOverviewFacade,
  adminOverviewReducer,
  loadAdminOverview$,
  AddonsFacade,
  addonsReducer,
  MetersFacade,
  metersReducer,
  SubscriptionMetersFacade,
  subscriptionMetersReducer,
  ServiceDetailFacade,
  serviceDetailReducer,
  enterServiceDetail$,
  loadServiceDetail$,
  loadServiceDetailHistory$,
  reloadServiceDetailHistoryOnFilters$,
  reloadServiceDetailHistoryOnMeterPush$,
  updateServiceDetailDisplayName$,
  clearServiceDetail$,
  restoreServiceDetailMetersSubscription$,
  subscribeBillingSubscriptionMeters$,
  unsubscribeBillingSubscriptionMeters$,
  adminCustomerProfilesReducer,
  adminSupplierProfilesReducer,
  adminEmployeeProfilesReducer,
  adminSupplierInvoiceManagerReducer,
  adminInvoiceManagerReducer,
  adminSubscriptionsReducer,
  adminMarkPaid$,
  adminMarkUnpaid$,
  adminVoidInvoice$,
  adminInvoiceManagerMarkPaid$,
  adminInvoiceManagerMarkUnpaid$,
  adminInvoiceManagerRefund$,
  adminInvoiceManagerVoid$,
  adminInvoiceManagerSend$,
  adminInvoiceManagerMarkSent$,
  adminInvoiceManagerSendCreditNote$,
  adminInvoiceManagerWriteOff$,
  createAdminCustomerProfile$,
  createManualInvoice$,
  deleteAdminCustomerProfile$,
  deleteManualInvoice$,
  issueManualInvoice$,
  loadAdminCustomerProfiles$,
  loadAdminCustomerProfileTrustScore$,
  loadAdminSubscriptions$,
  adminCancelSubscription$,
  adminWithdrawSubscription$,
  adminInstantCancelSubscription$,
  adminResumeSubscription$,
  adminConfirmSubscription$,
  adminDeclineSubscription$,
  loadAdminInvoiceManager$,
  loadAdminInvoiceSettlements$,
  recomputeAdminCustomerProfileTrustScore$,
  saveAdminCustomerProfileCustomData$,
  loadAdminSupplierProfiles$,
  loadAdminEmployeeProfiles$,
  createAdminEmployeeProfile$,
  updateAdminEmployeeProfile$,
  deleteAdminEmployeeProfile$,
  saveAdminEmployeeProfileCustomData$,
  EMPLOYEE_PROFILE_FEATURE_KEY,
  employeeProfileReducer,
  NOTIFICATION_PREFERENCES_FEATURE_KEY,
  notificationPreferencesReducer,
  loadNotificationPreferences$,
  updateNotificationPreferences$,
  reloadNotificationPreferencesAfterFailure$,
  loadEmployeeProfile$,
  reloadEmployeeProfileAfterAdminChange$,
  createAdminSupplierProfile$,
  updateAdminSupplierProfile$,
  deleteAdminSupplierProfile$,
  saveAdminSupplierProfileCustomData$,
  loadAdminSupplierInvoiceSummary$,
  loadAdminSupplierInvoiceManager$,
  parseSupplierInvoiceDocument$,
  createSupplierInvoice$,
  updateSupplierInvoice$,
  issueSupplierInvoice$,
  deleteSupplierInvoice$,
  adminSupplierInvoiceManagerVoid$,
  adminSupplierInvoiceManagerMarkPaid$,
  adminSupplierInvoiceManagerMarkUnpaid$,
  updateAdminCustomerProfile$,
  updateManualInvoice$,
  adminBillingReducer,
  adminDatevExportsReducer,
  adminFileManagerReducer,
  billingCapabilitiesReducer,
  billNow$,
  loadAdminAuditLogs$,
  loadAdminBillingSummary$,
  loadAdminOpenOverdue$,
  loadAdminStatisticsByCountry$,
  loadAdminStatisticsDunning$,
  loadAdminStatisticsByProduct$,
  loadAdminStatisticsSummary$,
  AvailabilityFacade,
  availabilityReducer,
  BackordersFacade,
  backordersReducer,
  shopReducer,
  cartReducer,
  connectCartSocket$,
  disconnectCartSocket$,
  loadCartOnConnect$,
  refreshCartOnFocus$,
  cartSocketUpdated$,
  reloadStaleCart$,
  loadCart$,
  loadCartSummary$,
  loadCartWhenPanelOpens$,
  loadCartWhenPageShown$,
  persistCartPanel$,
  addCartItem$,
  updateCartItem$,
  removeCartItem$,
  updateCart$,
  emptyCart$,
  applyCartPromotionCode$,
  removeCartPromotionCode$,
  checkoutCart$,
  reloadCartAfterCheckoutConflict$,
  CART_FEATURE_KEY,
  loadShopArticles$,
  loadShopArticle$,
  loadShopPlanArticles$,
  loadArticleOrders$,
  loadArticleOrdersSummary$,
  placeArticleOrder$,
  cancelArticleOrder$,
  withdrawArticleOrder$,
  loadDeliveryAddresses$,
  mutateDeliveryAddress$,
  adminArticleOrdersReducer,
  ADMIN_ARTICLE_ORDERS_EFFECTS,
  shipmentsReducer,
  loadShipments$,
  loadShipmentsSummary$,
  adminShipmentsReducer,
  loadAdminShipments$,
  loadAdminShipmentsSummary$,
  loadShipmentCarriers$,
  mutateAdminShipment$,
  reloadAdminShipmentsAfterMutation$,
  AdminShippingZonesFacade,
  adminShippingZonesReducer,
  ADMIN_SHIPPING_ZONES_FEATURE_KEY,
  loadAdminShippingZones$,
  createAdminShippingZone$,
  updateAdminShippingZone$,
  deleteAdminShippingZone$,
  adminBackordersReducer,
  loadAdminBackorders$,
  loadAdminBackordersSummary$,
  reloadAdminBackordersAfterMutation$,
  mutateAdminBackorder$,
  billingDashboardSocketApplicationErrorFallback$,
  BillingDashboardSocketFacade,
  billingDashboardSocketReducer,
  cancelBackorder$,
  cancelSubscription$,
  checkAvailability$,
  checkAvailabilityAlternatives$,
  connectBillingDashboardSocket$,
  connectBillingDashboardSocketFailureFallback$,
  createInvoice$,
  createServicePlan$,
  createServiceType$,
  createSubscription$,
  createAddon$,
  ScriptsFacade,
  scriptsReducer,
  createScript$,
  updateScript$,
  deleteScript$,
  loadScripts$,
  loadScriptsBatch$,
  loadScript$,
  loadAddons$,
  loadAddonsBatch$,
  loadAddon$,
  updateAddon$,
  deleteAddon$,
  loadMeters$,
  loadMetersBatch$,
  loadMeter$,
  createMeter$,
  updateMeter$,
  deleteMeter$,
  loadSubscriptionMeters$,
  loadMeterEntries$,
  reloadMeterEntriesAfterMutation$,
  createMeterEntry$,
  updateMeterEntry$,
  deleteMeterEntry$,
  CustomerProfileFacade,
  customerProfileReducer,
  deleteServicePlan$,
  deleteServiceType$,
  disconnectBillingDashboardSocket$,
  InvoicesFacade,
  invoicesReducer,
  loadBackorders$,
  loadCustomerProfile$,
  loadInvoices$,
  loadInvoicesSummary$,
  loadInvoiceDetails$,
  loadOpenOverdueInvoices$,
  loadHistoryInvoices$,
  reloadInvoicesAfterCreate$,
  initiatePaymentRedirect$,
  loadOverviewServerInfo$,
  reloadProvisioningAfterOrder$,
  loadProviderDetails$,
  loadServicePlan$,
  loadServicePlans$,
  loadServicePlansBatch$,
  loadServiceType$,
  loadServiceTypes$,
  loadServiceTypesBatch$,
  loadSubscription$,
  loadSubscriptions$,
  loadSubscriptionsSummary$,
  reloadSubscriptionsSummaryAfterMutation$,
  previewPricing$,
  restartServer$,
  resumeSubscription$,
  retryBackorder$,
  withdrawSubscription$,
  ServicePlansFacade,
  servicePlansReducer,
  ServiceTypesFacade,
  serviceTypesReducer,
  serverActionFailureToast$,
  startServer$,
  stopServer$,
  SubscriptionServerInfoFacade,
  subscriptionServerInfoReducer,
  SubscriptionsFacade,
  subscriptionsReducer,
  SubscriptionConfigChangeFacade,
  subscriptionConfigChangeReducer,
  loadConfigChangeEligibility$,
  previewConfigChange$,
  submitConfigChange$,
  updateCustomerProfile$,
  setupAutoBilling$,
  setupAutoBillingRedirect$,
  enableAutoBilling$,
  disableAutoBilling$,
  updateServicePlan$,
  updateServiceType$,
  loadBillingCapabilities$,
  loadAdminDatevExports$,
  triggerDatevExport$,
  triggerDatevExportSuccessReload$,
  pollQueuedDatevExports$,
  expireQueuedDatevExports$,
  downloadDatevExport$,
  listAdminFileManagerDirectory$,
  refreshAdminFileManager$,
  downloadAdminFileManagerFile$,
  downloadAdminFileManagerArchive$,
  downloadAdminFileManagerByDocumentId$,
  verifyAdminFileManagerFile$,
  ProjectsFacade,
  projectsReducer,
  loadProjects$,
  loadProjectsCatalogSummary$,
  loadProjectDetail$,
  loadProjectSummary$,
  loadAdminProjects$,
  loadAdminProjectDetail$,
  createAdminProject$,
  updateAdminProject$,
  deleteAdminProject$,
  billProjectTime$,
  ProjectTicketsFacade,
  projectTicketsReducer,
  loadProjectTickets$,
  openProjectTicketDetail$,
  createProjectTicket$,
  updateProjectTicket$,
  deleteProjectTicket$,
  addProjectTicketComment$,
  ProjectMilestonesFacade,
  projectMilestonesReducer,
  loadProjectMilestones$,
  createProjectMilestone$,
  updateProjectMilestone$,
  lockProjectMilestone$,
  deleteProjectMilestone$,
  ProjectTimeEntriesFacade,
  projectTimeEntriesReducer,
  loadProjectTimeEntries$,
  loadProjectTicketTimeEntriesPage$,
  loadProjectTicketTimeEntriesOnDetailOpen$,
  reloadProjectTicketTimeEntriesPageAfterChange$,
  clearProjectTicketTimeEntriesOnDetailClose$,
  createProjectTimeEntry$,
  updateProjectTimeEntry$,
  deleteProjectTimeEntry$,
  ProjectBoardSocketFacade,
  projectBoardSocketReducer,
  connectProjectBoardSocket$,
  disconnectProjectBoardSocket$,
  restoreProjectBoardSocketProject$,
  PublicWithdrawalFacade,
  publicWithdrawalReducer,
  DocumentSigningFacade,
  documentSigningReducer,
  openDocumentSigning$,
  loadDocumentSigningSession$,
  requestDocumentSigningCode$,
  confirmDocumentSigning$,
  signDocument$,
  declineDocument$,
  uploadPaperSignature$,
  reloadDocumentSigningAfterAction$,
  DocumentsFacade,
  documentsReducer,
  loadDocumentsToSign$,
  loadDocuments$,
  loadDocumentDetail$,
  reloadDocumentsAfterSigning$,
  DocumentVerificationFacade,
  documentVerificationReducer,
  verifyDocumentFile$,
  lookupDocumentId$,
  loadPublicWithdrawalAddressee$,
  requestPublicWithdrawal$,
  verifyPublicWithdrawalCode$,
  confirmPublicWithdrawal$,
  AdminPromotionsFacade,
  adminPromotionsReducer,
  AdminDocumentBlocksFacade,
  adminDocumentBlocksReducer,
  AdminDocumentTemplatesFacade,
  adminDocumentTemplatesReducer,
  AdminDocumentsFacade,
  adminDocumentsReducer,
  loadAdminDocuments$,
  loadAdminDocument$,
  createAdminDocument$,
  updateAdminDocument$,
  sendAdminDocument$,
  voidAdminDocument$,
  replaceAdminDocumentParty$,
  resendAdminDocumentInvitation$,
  addAdminDocumentLink$,
  removeAdminDocumentLink$,
  deliverAdminDocument$,
  deleteAdminDocument$,
  loadAdminDocumentBlocks$,
  loadAdminDocumentBlock$,
  createAdminDocumentBlock$,
  updateAdminDocumentBlock$,
  publishAdminDocumentBlock$,
  archiveAdminDocumentBlock$,
  loadAdminDocumentBlockVersions$,
  loadAdminDocumentTemplates$,
  loadAdminDocumentTemplate$,
  createAdminDocumentTemplate$,
  updateAdminDocumentTemplate$,
  publishAdminDocumentTemplate$,
  archiveAdminDocumentTemplate$,
  loadAdminDocumentTemplateVersions$,
  AdminOffersFacade,
  adminOffersReducer,
  OffersFacade,
  offersReducer,
  loadAdminOffers$,
  loadAdminOfferStatistics$,
  createAdminOffer$,
  updateAdminOffer$,
  deleteAdminOffer$,
  archiveAdminOffer$,
  sendAdminOffer$,
  markAdminOfferSent$,
  sendAdminOfferConfirmation$,
  issueAdminOfferHeldInvoice$,
  rescheduleAdminOfferHeldInvoice$,
  acceptAdminOffer$,
  declineAdminOffer$,
  revokeAdminOffer$,
  reloadAdminOfferStatisticsAfterMutation$,
  loadAdminOfferAuditLogs$,
  loadOffersSummary$,
  loadPendingOffers$,
  loadHistoryOffers$,
  loadOfferDetails$,
  acceptOffer$,
  declineOffer$,
  reloadOffersAfterResponse$,
  loadAdminPromotions$,
  createAdminPromotion$,
  updateAdminPromotion$,
  deactivateAdminPromotion$,
  loadAdminPromotionRedemptions$,
  PromotionsFacade,
  promotionsReducer,
  loadActivePromotions$,
  loadPromotionRedemptions$,
  validatePromotion$,
  redeemPromotion$,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import type { DecabillUi } from '@forepath/decabill/frontend/util-contributor-host';
import {
  adminGuard,
  adminOnlyGuard,
  authGuard,
  identityAuthProviders,
  identityAuthRoutes,
  roleHomeGuard,
} from '@forepath/identity/frontend';
import { provideActionCenter, provideActionCenterPresenters } from '@forepath/shared/frontend/feature-action-center';
import {
  createNotificationAdminRoutes,
  notificationAdminProviders,
} from '@forepath/shared/frontend/feature-notifications';
import {
  SETTINGS_ADMIN_LABELS,
  createSettingsAdminRoutes,
  settingsAdminProviders,
} from '@forepath/shared/frontend/feature-settings';
import { createUpdatesAdminRoutes, updatesAdminProviders } from '@forepath/shared/frontend/feature-updates';
import { provideFpcControlSize } from '@forepath/shared/frontend/ui-components';
import { INDEXABLE_ROUTE_DATA } from '@forepath/shared/frontend/util-meta';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';
import { provideMonacoEditor } from 'ngx-monaco-editor-v2';

import {
  DECABILL_PLATFORM_ACTION_LINKS,
  decabillActionCenterPresenters,
} from './action-center/decabill-action-center.presenters';
import { CONSOLE_MODE_HOME } from './container/console-mode';
import { CONTRIBUTOR_HOST_PROVIDERS } from './contributors/contributor-host.providers';
import { toContributorUiModule } from './contributors/contributor-ui.adapter';
import {
  buildContributorPageRoutes,
  collectContributorNgrx,
  collectContributorPages,
  collectContributorPageTabs,
  collectContributorRoutes,
  collectDnsAccountSections,
  collectDnsZoneRoutes,
  type ContributorPagesByArea,
  withContributorSettingLabels,
} from './contributors/contributor-ui.registry';
import { CONTRIBUTOR_UI_MODULES } from './contributors/contributor-ui.tokens';
import { CONTRIBUTOR_PAGE_TABS, DNS_ACCOUNT_SECTIONS } from './contributors/contributor-ui.types';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from './contributors/first-party-contributor-ui.modules';
import {
  ADMIN_DOCUMENTS_SECTION_KEY,
  adminDocumentsLegacyTabRedirect,
} from './documents/admin/admin-documents-routing';
import { documentUnsavedChangesGuard } from './documents/authoring/unsaved-changes/unsaved-changes';
import { accountingEnabledGuard, accountingGlobalAccessGuard } from './guards/accounting-enabled.guard';
import { billingAdminGuard } from './guards/billing-admin.guard';
import { contributorPageGuard } from './guards/contributor-page.guard';
import { datevExportEnabledGuard } from './guards/datev-export-enabled.guard';
import { publicWithdrawalAccessGuard } from './guards/public-withdrawal-access.guard';
import { provideDecabillNotificationPresenters } from './notifications/decabill-notification.presenters';
import { BILLING_SETTINGS_LABELS } from './settings/billing-settings-labels';

const contributorPageTitle = (page: { title?: string; label?: string }) => () =>
  buildPageTitle(page.title ?? page.label ?? '');
/** Fleet state (facade, reducer, effects): provided once on the console root, see the providers below. */
const VEHICLE_STATE_PROVIDERS = [
  VehiclesFacade,
  provideState('vehicles', vehiclesReducer),
  provideEffects({
    loadVehicleResource$,
    runVehicleMutation$,
    reloadVehicleResources$,
    reloadVehiclesOnTenantChange$,
  }),
];
/** Inventory state (facade, reducer, effects): provided once on the console root, see the providers below. */
const INVENTORY_STATE_PROVIDERS = [
  InventoryFacade,
  provideState('inventory', inventoryReducer),
  provideEffects({
    loadInventoryWarehouses$,
    loadInventoryCompartments$,
    loadInventoryCompartmentStock$,
    loadInventoryArticles$,
    loadInventoryArticleStock$,
    loadInventoryRequests$,
    loadInventoryMovements$,
    loadInventoryLendings$,
    loadInventorySerialUnits$,
    loadInventorySummary$,
    loadInventoryArticle$,
    reloadInventorySlices$,
    runInventoryMutation$,
    refreshSelectedInventoryArticle$,
    connectInventorySocket$,
    disconnectInventorySocket$,
    reloadInventoryOnLiveChange$,
  }),
];

/**
 * The pages of the console. The application adds its areas and contributors, because this library may not know them.
 */
export function createBillingConsoleRoutes(areaRoutes: Route[], contributorUis: readonly DecabillUi[]): Route[] {
  const contributors = [...FIRST_PARTY_CONTRIBUTOR_UI_MODULES, ...contributorUis.map(toContributorUiModule)];
  const contributorNgrx = collectContributorNgrx(contributors);
  const contributorRoutes = collectContributorRoutes(contributors);
  const contributorPages: ContributorPagesByArea = collectContributorPages(contributors);

  return [
    {
      path: '',
      loadComponent: () => import('./container/container.component').then((m) => m.BillingConsoleContainerComponent),
      children: [
        {
          // Home of the highest console mode: admin overview (admins, managers) or the customer overview.
          path: '',
          pathMatch: 'full',
          canActivate: [roleHomeGuard(CONSOLE_MODE_HOME)],
          children: [],
        },
        // Identity auth routes (login, register, password reset, email confirmation, user management)
        ...identityAuthRoutes,
        ...createNotificationAdminRoutes([authGuard, adminGuard]),
        ...createUpdatesAdminRoutes([authGuard, billingAdminGuard]),
        ...areaRoutes,
        {
          path: 'withdrawal',
          loadComponent: () =>
            import('./public-withdrawal/public-withdrawal.component').then((m) => m.PublicWithdrawalComponent),
          canActivate: [publicWithdrawalAccessGuard],
          title: () => buildPageTitle($localize`:@@featurePublicWithdrawal-page:Withdrawal`),
          // Public page (EU withdrawal function): indexable, unlike the rest of the console.
          data: INDEXABLE_ROUTE_DATA,
          providers: [
            // Public page (no auth guard): regular-size buttons and fields, not the console's dense `sm`.
            provideFpcControlSize('md'),
            PublicWithdrawalFacade,
            provideState('publicWithdrawal', publicWithdrawalReducer),
            provideEffects({
              loadPublicWithdrawalAddressee$,
              requestPublicWithdrawal$,
              verifyPublicWithdrawalCode$,
              confirmPublicWithdrawal$,
            }),
          ],
        },
        {
          // Signing link of external signers: open to anonymous and signed-in visitors alike (no guard).
          path: 'sign/:token',
          loadComponent: () =>
            import('./documents/public-signing-page/public-signing-page.component').then(
              (m) => m.PublicSigningPageComponent,
            ),
          title: () => buildPageTitle($localize`:@@featureDocumentSigning-publicPage:Sign document`),
          providers: [provideFpcControlSize('md')],
        },
        {
          // Public verification of issued documents (upload or Document ID; `?documentId=` from the protocol QR code).
          path: 'verify',
          loadComponent: () =>
            import('./documents/verify-page/verify-page.component').then((m) => m.DocumentVerifyPageComponent),
          title: () => buildPageTitle($localize`:@@featureDocumentVerify-page:Verify document`),
          providers: [
            provideFpcControlSize('md'),
            DocumentVerificationFacade,
            provideState('documentVerification', documentVerificationReducer),
            provideEffects({ verifyDocumentFile$, lookupDocumentId$ }),
          ],
        },
        {
          path: 'dashboard',
          pathMatch: 'full',
          canActivate: [authGuard],
          loadComponent: () => import('./overview/overview.component').then((m) => m.OverviewComponent),
          title: () => buildPageTitle($localize`:@@featureContainer-overviewPage:Dashboard`),
        },
        {
          // Orders page: routed tabs (subscriptions, articles, backorders, shipments), one page component (route data).
          path: 'orders',
          canActivate: [authGuard],
          children: [
            { path: '', pathMatch: 'full', redirectTo: 'subscriptions' },
            {
              path: 'subscriptions',
              loadComponent: () =>
                import('./subscriptions/subscriptions.component').then((m) => m.SubscriptionsComponent),
              data: { ordersTab: 'subscriptions' },
              title: () => buildPageTitle($localize`:@@featureContainer-ordersPage:Orders`),
            },
            {
              path: 'articles',
              loadComponent: () =>
                import('./subscriptions/subscriptions.component').then((m) => m.SubscriptionsComponent),
              data: { ordersTab: 'articles' },
              title: () => buildPageTitle($localize`:@@featureContainer-ordersPage:Orders`),
            },
            {
              path: 'backorders',
              loadComponent: () =>
                import('./subscriptions/subscriptions.component').then((m) => m.SubscriptionsComponent),
              data: { ordersTab: 'backorders' },
              title: () => buildPageTitle($localize`:@@featureContainer-ordersPage:Orders`),
            },
            {
              path: 'shipments',
              loadComponent: () =>
                import('./subscriptions/subscriptions.component').then((m) => m.SubscriptionsComponent),
              data: { ordersTab: 'shipments' },
              title: () => buildPageTitle($localize`:@@featureContainer-ordersPage:Orders`),
            },
            {
              // One checkout for the whole cart (articles and plans): delivery, code, legal acceptance, result.
              path: 'checkout',
              loadComponent: () =>
                import('./checkout-page/checkout-page.component').then((m) => m.CheckoutPageComponent),
              title: () => buildPageTitle($localize`:@@featureCart-checkoutPage:Checkout`),
            },
          ],
        },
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
                    import('./service-detail-page/service-detail-route/service-detail-route.component').then(
                      (m) => m.ServiceDetailRouteComponent,
                    ),
                  data: { serviceViewMode: 'customer' },
                  title: () => buildPageTitle($localize`:@@featureContainer-serviceDetailPage:Service`),
                },
              ],
            },
          ],
        },
        {
          path: 'promotions',
          canActivate: [authGuard],
          loadComponent: () =>
            import('./promotions-page/promotions-page.component').then((m) => m.PromotionsPageComponent),
          title: () => buildPageTitle($localize`:@@featureContainer-promotionsPage:Promotions`),
        },
        {
          path: 'offers',
          canActivate: [authGuard],
          loadComponent: () => import('./offers-page/offers-page.component').then((m) => m.OffersPageComponent),
          title: () => buildPageTitle($localize`:@@featureContainer-offersPage:Offers`),
        },
        {
          path: 'invoices',
          canActivate: [authGuard],
          loadComponent: () => import('./invoices/invoices.component').then((m) => m.InvoicesComponent),
          title: () => buildPageTitle($localize`:@@featureContainer-invoicesPage:Invoices`),
        },
        {
          // Documents of the customer: signature requests, copies and shared documents; signing on the detail page.
          path: 'documents',
          canActivate: [authGuard],
          children: [
            {
              path: '',
              pathMatch: 'full',
              loadComponent: () =>
                import('./documents/customer/customer-documents-page/customer-documents-page.component').then(
                  (m) => m.CustomerDocumentsPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-documentsPage:Documents`),
            },
            {
              path: ':id',
              loadComponent: () =>
                import(
                  './documents/customer/customer-document-detail-page/customer-document-detail-page.component'
                ).then((m) => m.CustomerDocumentDetailPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-documentPage:Document`),
            },
          ],
        },
        {
          // The customer's own cloud provider accounts ("bring your own cloud"), used by plans that allow them.
          path: 'cloud-accounts',
          canActivate: [authGuard],
          children: [
            {
              path: '',
              pathMatch: 'full',
              loadComponent: () =>
                import('./cloud-accounts/cloud-accounts-page/cloud-accounts-page.component').then(
                  (m) => m.CloudAccountsPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-cloudAccountsPage:Cloud accounts`),
            },
            // Own accounts at DNS providers (before `:id`, cloud account ids are UUIDs).
            {
              path: 'dns',
              loadComponent: () =>
                import('./cloud-accounts/dns-accounts-page/dns-accounts-page.component').then(
                  (m) => m.DnsAccountsPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-dnsAccountsPage:DNS accounts`),
            },
            {
              path: 'dns/:id',
              loadComponent: () =>
                import('./cloud-accounts/dns-account-detail-page/dns-account-detail-page.component').then(
                  (m) => m.DnsAccountDetailPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-dnsAccountPage:DNS account`),
            },
            // Own accounts at domain registrars: the same list, their details open under `:id`.
            {
              path: 'domains',
              data: { kind: 'domain' },
              loadComponent: () =>
                import('./cloud-accounts/cloud-accounts-page/cloud-accounts-page.component').then(
                  (m) => m.CloudAccountsPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-domainAccountsPage:Domain accounts`),
            },
            {
              path: ':id',
              loadComponent: () =>
                import('./cloud-accounts/cloud-account-detail-page/cloud-account-detail-page.component').then(
                  (m) => m.CloudAccountDetailPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-cloudAccountPage:Cloud account`),
            },
          ],
        },
        {
          path: 'projects',
          canActivate: [authGuard],
          children: [
            {
              path: '',
              loadComponent: () =>
                import('./projects-page/projects-page.component').then((m) => m.ProjectsPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-projectsPage:Projects`),
            },
            {
              path: ':projectId',
              children: [
                { path: '', pathMatch: 'full', redirectTo: 'board' },
                {
                  path: ':tab',
                  loadComponent: () =>
                    import('./project-detail-page/project-detail-page.component').then(
                      (m) => m.ProjectDetailPageComponent,
                    ),
                  data: { projectViewMode: 'customer' },
                  title: () => buildPageTitle($localize`:@@featureContainer-projectDetailPage:Project`),
                },
              ],
            },
          ],
        },
        ...contributorRoutes.customer,
        ...buildContributorPageRoutes(
          contributorPages.customer,
          'customer',
          [authGuard, contributorPageGuard],
          contributorPageTitle,
        ),
        {
          path: 'administration',
          children: [
            {
              path: 'overview',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-overview-page/admin-overview-page.component').then((m) => m.AdminOverviewPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-adminOverviewPage:Dashboard`),
              providers: [
                AdminOverviewFacade,
                provideState('adminOverview', adminOverviewReducer),
                provideEffects({ loadAdminOverview$ }),
              ],
            },
            {
              path: 'service-types',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./service-types-page/service-types-page.component').then((m) => m.ServiceTypesPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-serviceTypesPage:Service providers`),
            },
            {
              path: 'dns-zones',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./dns-zones-page/dns-zones-page.component').then((m) => m.DnsZonesPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-dnsZonesPage:DNS zones`),
            },
            {
              path: 'dns-zones/:domainId',
              canActivate: [authGuard, billingAdminGuard],
              data: { dnsDomainsAdmin: true },
              title: () => buildPageTitle($localize`:@@featureContainer-dnsZonePage:DNS zone`),
              children: collectDnsZoneRoutes(contributors),
            },
            {
              // Renamed from "Cloud-Init configs".
              path: 'cloud-init-configs',
              redirectTo: 'scripts',
              pathMatch: 'full',
            },
            {
              path: 'scripts',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () => import('./scripts-page/scripts-page.component').then((m) => m.ScriptsPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-scriptsPage:Scripts`),
            },
            {
              path: 'addons',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () => import('./addons-page/addons-page.component').then((m) => m.AddonsPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-addonsPage:Add-ons`),
            },
            {
              path: 'meters',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () => import('./meters-page/meters-page.component').then((m) => m.MetersPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-metersPage:Usage meters`),
            },
            {
              path: 'service-plans',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./service-plans-page/service-plans-page.component').then((m) => m.ServicePlansPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-servicePlansPage:Service plans`),
            },
            {
              path: 'promotions',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-promotions-page/admin-promotions-page.component').then(
                  (m) => m.AdminPromotionsPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminPromotionsPage:Promotions`),
            },
            {
              // Documents, templates and building blocks (publishing templates / blocks: admins only, checked in the page).
              path: 'documents',
              canActivate: [authGuard, billingAdminGuard],
              children: [
                {
                  path: '',
                  pathMatch: 'full',
                  // Old `?tab=templates|building-blocks` links of the former tab page open the list pages.
                  canActivate: [adminDocumentsLegacyTabRedirect],
                  loadComponent: () =>
                    import('./documents/admin/admin-documents-page/admin-documents-page.component').then(
                      (m) => m.AdminDocumentsPageComponent,
                    ),
                  data: { [ADMIN_DOCUMENTS_SECTION_KEY]: 'documents' },
                  title: () => buildPageTitle($localize`:@@featureContainer-adminDocumentsPage:Documents`),
                },
                {
                  // "New document" is a dialog of the documents list: old links open it there (link / template kept).
                  path: 'new',
                  pathMatch: 'full',
                  redirectTo: ({ queryParams }) =>
                    inject(Router).createUrlTree(['/administration/documents'], {
                      queryParams: { ...queryParams, new: '1' },
                    }),
                },
                {
                  path: 'templates',
                  pathMatch: 'full',
                  loadComponent: () =>
                    import('./documents/admin/admin-documents-page/admin-documents-page.component').then(
                      (m) => m.AdminDocumentsPageComponent,
                    ),
                  data: { [ADMIN_DOCUMENTS_SECTION_KEY]: 'templates' },
                  title: () => buildPageTitle($localize`:@@featureContainer-adminDocumentTemplatesPage:Templates`),
                },
                {
                  path: 'building-blocks',
                  pathMatch: 'full',
                  loadComponent: () =>
                    import('./documents/admin/admin-documents-page/admin-documents-page.component').then(
                      (m) => m.AdminDocumentsPageComponent,
                    ),
                  data: { [ADMIN_DOCUMENTS_SECTION_KEY]: 'building-blocks' },
                  title: () => buildPageTitle($localize`:@@featureContainer-adminDocumentBlocksPage:Building blocks`),
                },
                {
                  // Document signing PKI of the tenant (admins only, like the backend).
                  path: 'signing-keys',
                  pathMatch: 'full',
                  canActivate: [adminOnlyGuard],
                  loadComponent: () =>
                    import('./documents/admin/admin-signing-keys-page/admin-signing-keys-page.component').then(
                      (m) => m.AdminSigningKeysPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-adminSigningKeysPage:Signing keys`),
                },
                {
                  path: 'templates/:id',
                  canDeactivate: [documentUnsavedChangesGuard],
                  loadComponent: () =>
                    import(
                      './documents/admin/document-template-editor-page/document-template-editor-page.component'
                    ).then((m) => m.DocumentTemplateEditorPageComponent),
                  title: () => buildPageTitle($localize`:@@featureContainer-adminDocumentTemplatePage:Template`),
                },
                {
                  path: 'building-blocks/:id',
                  canDeactivate: [documentUnsavedChangesGuard],
                  loadComponent: () =>
                    import(
                      './documents/admin/document-building-block-editor-page/document-building-block-editor-page.component'
                    ).then((m) => m.DocumentBuildingBlockEditorPageComponent),
                  title: () => buildPageTitle($localize`:@@featureContainer-adminDocumentBlockPage:Building block`),
                },
                {
                  // "My signatures": the employee signs their own party.
                  path: ':id/sign',
                  loadComponent: () =>
                    import('./documents/employee-signing-page/employee-signing-page.component').then(
                      (m) => m.EmployeeSigningPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-adminDocumentSignPage:Sign document`),
                },
                {
                  path: ':id',
                  canDeactivate: [documentUnsavedChangesGuard],
                  loadComponent: () =>
                    import('./documents/admin/document-detail-page/document-detail-page.component').then(
                      (m) => m.DocumentDetailPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-adminDocumentPage:Document`),
                },
              ],
            },
            {
              path: 'offers',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-offers-page/admin-offers-page.component').then((m) => m.AdminOffersPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-adminOffersPage:Offers`),
            },
            {
              path: 'billing',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-billing-page/admin-billing-page.component').then((m) => m.AdminBillingPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-adminBillingPage:Billing`),
            },
            {
              path: 'customer-profiles',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-customer-profiles-page/admin-customer-profiles-page.component').then(
                  (m) => m.AdminCustomerProfilesPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminProfilesPage:Customer profiles`),
              children: [
                { path: ':profileId', pathMatch: 'full', redirectTo: ':profileId/overview' },
                {
                  path: ':profileId/:tab',
                  loadComponent: () =>
                    import('./profile-detail/customer-profile-detail-page/customer-profile-detail-page.component').then(
                      (m) => m.CustomerProfileDetailPageComponent,
                    ),
                  title: () =>
                    buildPageTitle($localize`:@@featureContainer-customerProfileDetailPage:Customer profile`),
                },
              ],
            },
            {
              // Employees (admin and manager staff records): admin-only, like the settings.
              path: 'employee-profiles',
              canActivate: [authGuard, adminOnlyGuard],
              loadComponent: () =>
                import('./admin-employee-profiles-page/admin-employee-profiles-page.component').then(
                  (m) => m.AdminEmployeeProfilesPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminEmployeeProfilesPage:Employees`),
              children: [
                { path: ':profileId', pathMatch: 'full', redirectTo: ':profileId/overview' },
                {
                  path: ':profileId/:tab',
                  loadComponent: () =>
                    import('./profile-detail/employee-profile-detail-page/employee-profile-detail-page.component').then(
                      (m) => m.EmployeeProfileDetailPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-employeeProfileDetailPage:Employee`),
                },
              ],
              providers: [
                AdminEmployeeProfilesFacade,
                provideState('adminEmployeeProfiles', adminEmployeeProfilesReducer),
                provideEffects({
                  loadAdminEmployeeProfiles$,
                  createAdminEmployeeProfile$,
                  updateAdminEmployeeProfile$,
                  deleteAdminEmployeeProfile$,
                  saveAdminEmployeeProfileCustomData$,
                }),
              ],
            },
            {
              path: 'supplier-profiles',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-supplier-profiles-page/admin-supplier-profiles-page.component').then(
                  (m) => m.AdminSupplierProfilesPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminSupplierProfilesPage:Supplier profiles`),
              children: [
                { path: ':profileId', pathMatch: 'full', redirectTo: ':profileId/overview' },
                {
                  path: ':profileId/:tab',
                  loadComponent: () =>
                    import('./profile-detail/supplier-profile-detail-page/supplier-profile-detail-page.component').then(
                      (m) => m.SupplierProfileDetailPageComponent,
                    ),
                  title: () =>
                    buildPageTitle($localize`:@@featureContainer-supplierProfileDetailPage:Supplier profile`),
                },
              ],
            },
            {
              path: 'subscriptions',
              canActivate: [authGuard, billingAdminGuard],
              children: [
                {
                  path: '',
                  loadComponent: () =>
                    import('./admin-subscriptions-page/admin-subscriptions-page.component').then(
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
                        import('./service-detail-page/service-detail-route/service-detail-route.component').then(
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
              path: 'article-orders',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-article-orders-page/admin-article-orders-page.component').then(
                  (m) => m.AdminArticleOrdersPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminArticleOrdersPage:Goods`),
            },
            {
              path: 'backorders',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-backorders-page/admin-backorders-page.component').then(
                  (m) => m.AdminBackordersPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminBackordersPage:Backorders`),
            },
            {
              path: 'shipments',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-shipments-page/admin-shipments-page.component').then(
                  (m) => m.AdminShipmentsPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminShipmentsPage:Shipments`),
            },
            {
              // Tab "Shipping zones" of the shipments section.
              path: 'shipments/zones',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-shipping-page/admin-shipping-page.component').then((m) => m.AdminShippingPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-adminShippingPage:Shipping zones`),
            },
            { path: 'shipping', redirectTo: 'shipments/zones', pathMatch: 'full' },
            {
              path: 'projects',
              canActivate: [authGuard, billingAdminGuard],
              children: [
                {
                  path: '',
                  loadComponent: () =>
                    import('./admin-projects-page/admin-projects-page.component').then(
                      (m) => m.AdminProjectsPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-adminProjectsPage:Projects`),
                },
                {
                  path: ':projectId',
                  children: [
                    { path: '', pathMatch: 'full', redirectTo: 'board' },
                    {
                      path: ':tab',
                      loadComponent: () =>
                        import('./project-detail-page/project-detail-page.component').then(
                          (m) => m.ProjectDetailPageComponent,
                        ),
                      data: { projectViewMode: 'admin' },
                      title: () => buildPageTitle($localize`:@@featureContainer-adminProjectDetailPage:Project`),
                    },
                  ],
                },
              ],
            },
            {
              path: 'inventory',
              canActivate: [authGuard, billingAdminGuard],
              children: [
                {
                  path: '',
                  loadComponent: () =>
                    import('./inventory/inventory-warehouses-page/inventory-warehouses-page.component').then(
                      (m) => m.InventoryWarehousesPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-inventoryPage:Inventory`),
                },
                {
                  path: 'articles',
                  loadComponent: () =>
                    import('./inventory/inventory-articles-page/inventory-articles-page.component').then(
                      (m) => m.InventoryArticlesPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-inventoryArticlesPage:Articles`),
                },
                {
                  path: 'articles/:articleId',
                  loadComponent: () =>
                    import('./inventory/inventory-article-detail-page/inventory-article-detail-page.component').then(
                      (m) => m.InventoryArticleDetailPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-inventoryArticlePage:Article`),
                },
                {
                  path: 'requests',
                  loadComponent: () =>
                    import('./inventory/inventory-requests-page/inventory-requests-page.component').then(
                      (m) => m.InventoryRequestsPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-inventoryRequestsPage:Withdrawal requests`),
                },
                {
                  path: 'documents',
                  loadComponent: () =>
                    import('./inventory/inventory-documents-page/inventory-documents-page.component').then(
                      (m) => m.InventoryDocumentsPageComponent,
                    ),
                  title: () =>
                    buildPageTitle($localize`:@@featureContainer-inventoryDocumentsPage:Inventory documents`),
                },
                {
                  path: 'lendings',
                  loadComponent: () =>
                    import('./inventory/inventory-lendings-page/inventory-lendings-page.component').then(
                      (m) => m.InventoryLendingsPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-inventoryLendingsPage:Lendings`),
                },
              ],
            },
            {
              path: 'exchange-rates',
              loadComponent: () =>
                import('./exchange-rates-page/exchange-rates-page.component').then((m) => m.ExchangeRatesPageComponent),
              canActivate: [authGuard, billingAdminGuard],
              title: () => buildPageTitle($localize`:@@featureContainer-exchangeRatesPage:Exchange rates`),
            },
            {
              path: 'cost-centers',
              canActivate: [authGuard, billingAdminGuard],
              providers: [
                CostCentersFacade,
                provideState('costCenters', costCentersReducer),
                provideEffects({
                  loadCostCenterResource$,
                  runCostCenterMutation$,
                  reloadCostCenterResources$,
                  reloadCostCentersOnTenantChange$,
                }),
              ],
              children: [
                {
                  path: '',
                  loadComponent: () =>
                    import('./cost-centers/cost-centers-page/cost-centers-page.component').then(
                      (m) => m.CostCentersPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-costCentersPage:Cost centers`),
                },
                {
                  path: 'journal',
                  loadComponent: () =>
                    import('./cost-centers/cost-center-journal-page/cost-center-journal-page.component').then(
                      (m) => m.CostCenterJournalPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-costCenterJournalPage:Cost center journal`),
                },
                {
                  path: 'statistics',
                  loadComponent: () =>
                    import('./cost-centers/cost-center-statistics-page/cost-center-statistics-page.component').then(
                      (m) => m.CostCenterStatisticsPageComponent,
                    ),
                  title: () =>
                    buildPageTitle($localize`:@@featureContainer-costCenterStatisticsPage:Cost accounting statistics`),
                },
                {
                  path: 'allocations',
                  loadComponent: () =>
                    import('./cost-centers/cost-center-allocations-page/cost-center-allocations-page.component').then(
                      (m) => m.CostCenterAllocationsPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-costCenterAllocationsPage:Allocations`),
                },
                {
                  path: 'assignments',
                  loadComponent: () =>
                    import('./cost-centers/cost-center-assignments-page/cost-center-assignments-page.component').then(
                      (m) => m.CostCenterAssignmentsPageComponent,
                    ),
                  title: () =>
                    buildPageTitle($localize`:@@featureContainer-costCenterAssignmentsPage:Cost center assignments`),
                },
                {
                  path: ':costCenterId',
                  loadComponent: () =>
                    import('./cost-centers/cost-center-detail-page/cost-center-detail-page.component').then(
                      (m) => m.CostCenterDetailPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-costCenterDetailPage:Cost center`),
                },
              ],
            },
            {
              path: 'vehicles',
              canActivate: [authGuard, billingAdminGuard],
              children: [
                {
                  path: '',
                  loadComponent: () =>
                    import('./vehicles/vehicles-page/vehicles-page.component').then((m) => m.VehiclesPageComponent),
                  title: () => buildPageTitle($localize`:@@featureVehiclesRoute-vehicles:Vehicles`),
                },
                {
                  path: 'logbook',
                  loadComponent: () =>
                    import('./vehicles/vehicles-section-page/vehicles-section-page.component').then(
                      (m) => m.VehiclesSectionPageComponent,
                    ),
                  data: { section: 'logbook' },
                  title: () => buildPageTitle($localize`:@@featureVehiclesRoute-logbook:Logbook`),
                },
                {
                  path: 'fuel',
                  loadComponent: () =>
                    import('./vehicles/vehicles-section-page/vehicles-section-page.component').then(
                      (m) => m.VehiclesSectionPageComponent,
                    ),
                  data: { section: 'fuel' },
                  title: () => buildPageTitle($localize`:@@featureVehiclesRoute-fuel:Fuel and charging`),
                },
                {
                  path: 'maintenance',
                  loadComponent: () =>
                    import('./vehicles/vehicles-section-page/vehicles-section-page.component').then(
                      (m) => m.VehiclesSectionPageComponent,
                    ),
                  data: { section: 'maintenance' },
                  title: () => buildPageTitle($localize`:@@featureVehiclesRoute-maintenance:Vehicle maintenance`),
                },
                {
                  path: 'drivers',
                  loadComponent: () =>
                    import('./vehicles/vehicles-section-page/vehicles-section-page.component').then(
                      (m) => m.VehiclesSectionPageComponent,
                    ),
                  data: { section: 'drivers' },
                  title: () => buildPageTitle($localize`:@@featureVehiclesRoute-drivers:Drivers`),
                },
                {
                  path: 'accidents',
                  loadComponent: () =>
                    import('./vehicles/vehicles-section-page/vehicles-section-page.component').then(
                      (m) => m.VehiclesSectionPageComponent,
                    ),
                  data: { section: 'accidents' },
                  title: () => buildPageTitle($localize`:@@featureVehiclesRoute-accidents:Accidents`),
                },
                {
                  path: 'statistics',
                  loadComponent: () =>
                    import('./vehicles/vehicles-statistics-page/vehicles-statistics-page.component').then(
                      (m) => m.VehiclesStatisticsPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureVehiclesRoute-statistics:Fleet statistics`),
                },
                {
                  path: ':vehicleId',
                  loadComponent: () =>
                    import('./vehicles/vehicle-detail-page/vehicle-detail-page.component').then(
                      (m) => m.VehicleDetailPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureVehiclesRoute-vehicle:Vehicle`),
                },
              ],
            },
            {
              path: 'accounting',
              canActivate: [authGuard, billingAdminGuard, accountingEnabledGuard],
              providers: [
                AccountingFacade,
                provideState('accounting', accountingReducer),
                provideEffects({
                  loadAccountingResource$,
                  runAccountingMutation$,
                  reloadAccountingResources$,
                  reloadAccountingOnTenantChange$,
                }),
              ],
              children: [
                {
                  path: '',
                  loadComponent: () =>
                    import('./accounting/accounting-overview-page/accounting-overview-page.component').then(
                      (m) => m.AccountingOverviewPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-accountingPage:Accounting`),
                },
                {
                  path: 'journal',
                  loadComponent: () =>
                    import('./accounting/accounting-journal-page/accounting-journal-page.component').then(
                      (m) => m.AccountingJournalPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-accountingJournalPage:Journal`),
                },
                {
                  path: 'accounts',
                  loadComponent: () =>
                    import('./accounting/accounting-accounts-page/accounting-accounts-page.component').then(
                      (m) => m.AccountingAccountsPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-accountingAccountsPage:Chart of accounts`),
                },
                {
                  path: 'banking',
                  loadComponent: () =>
                    import('./accounting/accounting-banking-page/accounting-banking-page.component').then(
                      (m) => m.AccountingBankingPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-accountingBankingPage:Banking`),
                },
                {
                  path: 'open-items',
                  loadComponent: () =>
                    import('./accounting/accounting-open-items-page/accounting-open-items-page.component').then(
                      (m) => m.AccountingOpenItemsPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-accountingOpenItemsPage:Open items`),
                },
                {
                  path: 'statements',
                  loadComponent: () =>
                    import('./accounting/accounting-statements-page/accounting-statements-page.component').then(
                      (m) => m.AccountingStatementsPageComponent,
                    ),
                  title: () =>
                    buildPageTitle($localize`:@@featureContainer-accountingStatementsPage:Statements & exports`),
                },
                {
                  path: 'vat-returns',
                  canActivate: [accountingGlobalAccessGuard],
                  loadComponent: () =>
                    import('./accounting/accounting-vat-returns-page/accounting-vat-returns-page.component').then(
                      (m) => m.AccountingVatReturnsPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-accountingVatReturnsPage:VAT returns`),
                },
                {
                  path: 'assets',
                  canActivate: [accountingGlobalAccessGuard],
                  loadComponent: () =>
                    import('./accounting/accounting-assets-page/accounting-assets-page.component').then(
                      (m) => m.AccountingAssetsPageComponent,
                    ),
                  title: () => buildPageTitle($localize`:@@featureContainer-accountingAssetsPage:Fixed assets`),
                },
              ],
            },
            {
              path: 'datev-exports',
              canActivate: [authGuard, billingAdminGuard, datevExportEnabledGuard],
              loadComponent: () =>
                import('./admin-datev-exports-page/admin-datev-exports-page.component').then(
                  (m) => m.AdminDatevExportsPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminDatevExportsPage:DATEV exports`),
            },
            {
              path: 'file-explorer',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-file-manager-page/admin-file-manager-page.component').then(
                  (m) => m.AdminFileManagerPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminFileExplorerPage:File explorer`),
            },
            {
              path: 'spooler',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./admin-spooler-page/admin-spooler-page.component').then((m) => m.AdminSpoolerPageComponent),
              title: () => buildPageTitle($localize`:@@featureContainer-adminSpoolerPage:Spooler`),
            },
            {
              path: 'dunning',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./dunning/admin-dunning-page/admin-dunning-page.component').then(
                  (m) => m.AdminDunningPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminDunningPage:Dunning`),
            },
            {
              path: 'dunning/:section',
              canActivate: [authGuard, billingAdminGuard],
              loadComponent: () =>
                import('./dunning/admin-dunning-page/admin-dunning-page.component').then(
                  (m) => m.AdminDunningPageComponent,
                ),
              title: () => buildPageTitle($localize`:@@featureContainer-adminDunningPage:Dunning`),
            },
            ...createSettingsAdminRoutes([authGuard, adminOnlyGuard], 'settings'),
            ...contributorRoutes.admin,
            ...buildContributorPageRoutes(
              contributorPages.admin,
              'admin',
              [authGuard, billingAdminGuard, contributorPageGuard],
              contributorPageTitle,
            ),
          ],
        },
        {
          path: '**',
          redirectTo: '',
        },
      ],
      providers: [
        ...identityAuthProviders,
        ...notificationAdminProviders,
        ...updatesAdminProviders,
        ...provideActionCenter(DECABILL_PLATFORM_ACTION_LINKS),
        provideActionCenterPresenters(decabillActionCenterPresenters),
        // Live notifications (toasts + notification center): server events and module notices.
        provideDecabillNotificationPresenters(),
        ...CONTRIBUTOR_HOST_PROVIDERS,
        { provide: CONTRIBUTOR_UI_MODULES, useValue: contributors },
        ...settingsAdminProviders,
        // Fleet and inventory state: registered once here. Route-level provideEffects run once per route injector and
        // PreloadAllModules creates every route injector, so a slice provided on several routes ran each mutation
        // several times (e.g. three POSTs for one licence check).
        ...VEHICLE_STATE_PROVIDERS,
        ...INVENTORY_STATE_PROVIDERS,
        { provide: CONTRIBUTOR_PAGE_TABS, useValue: collectContributorPageTabs(contributors) },
        { provide: DNS_ACCOUNT_SECTIONS, useValue: collectDnsAccountSections(contributors) },
        {
          provide: SETTINGS_ADMIN_LABELS,
          useValue: withContributorSettingLabels(BILLING_SETTINGS_LABELS, contributors),
        },
        ScriptsFacade,
        AddonsFacade,
        MetersFacade,
        SubscriptionMetersFacade,
        ServiceDetailFacade,
        ...contributorNgrx.facades,
        SubscriptionsFacade,
        SubscriptionConfigChangeFacade,
        SubscriptionServerInfoFacade,
        BillingDashboardSocketFacade,
        ServicePlansFacade,
        ServiceTypesFacade,
        InvoicesFacade,
        AdminBillingFacade,
        AdminDatevExportsFacade,
        AdminFileManagerFacade,
        BillingCapabilitiesFacade,
        ContributorNavigationFacade,
        CustomerServicesFacade,
        AdminInvoiceManagerFacade,
        AdminCustomerProfilesFacade,
        AdminSupplierProfilesFacade,
        AdminSupplierInvoiceManagerFacade,
        AdminSubscriptionsFacade,
        AdminPromotionsFacade,
        AdminDocumentBlocksFacade,
        AdminDocumentTemplatesFacade,
        AdminDocumentsFacade,
        AdminShippingZonesFacade,
        AdminOffersFacade,
        OffersFacade,
        // Signing is shared by /documents/:id, /administration/documents/:id/sign and /sign/:token: registered once here
        // (route-scoped effects would run twice after visiting two of these routes).
        DocumentSigningFacade,
        DocumentsFacade,
        PromotionsFacade,
        ProjectsFacade,
        ProjectTicketsFacade,
        ProjectMilestonesFacade,
        ProjectTimeEntriesFacade,
        ProjectBoardSocketFacade,
        BackordersFacade,
        CustomerProfileFacade,
        AvailabilityFacade,
        provideState('subscriptions', subscriptionsReducer),
        provideState('subscriptionConfigChange', subscriptionConfigChangeReducer),
        provideState('servicePlans', servicePlansReducer),
        provideState('serviceTypes', serviceTypesReducer),
        provideState('scripts', scriptsReducer),
        provideState('addons', addonsReducer),
        provideState('meters', metersReducer),
        provideState('subscriptionMeters', subscriptionMetersReducer),
        provideState('serviceDetail', serviceDetailReducer),
        ...contributorNgrx.states.map((state) => provideState(state.name, state.reducer)),
        provideState('invoices', invoicesReducer),
        provideState('adminBilling', adminBillingReducer),
        provideState('billingCapabilities', billingCapabilitiesReducer),
        provideState(CONTRIBUTOR_NAVIGATION_FEATURE_KEY, contributorNavigationReducer),
        provideState(CUSTOMER_SERVICES_FEATURE_KEY, customerServicesReducer),
        provideState('adminDatevExports', adminDatevExportsReducer),
        provideState('adminFileManager', adminFileManagerReducer),
        provideState('adminInvoiceManager', adminInvoiceManagerReducer),
        provideState('adminCustomerProfiles', adminCustomerProfilesReducer),
        provideState('adminSupplierProfiles', adminSupplierProfilesReducer),
        provideState('adminSupplierInvoiceManager', adminSupplierInvoiceManagerReducer),
        provideState('adminSubscriptions', adminSubscriptionsReducer),
        provideState('adminPromotions', adminPromotionsReducer),
        provideState('adminDocumentBlocks', adminDocumentBlocksReducer),
        provideState('adminDocumentTemplates', adminDocumentTemplatesReducer),
        provideState('adminDocuments', adminDocumentsReducer),
        provideState('adminOffers', adminOffersReducer),
        provideState('offers', offersReducer),
        provideState('documentSigning', documentSigningReducer),
        provideState('documents', documentsReducer),
        provideState('promotions', promotionsReducer),
        provideState('projects', projectsReducer),
        provideState('projectTickets', projectTicketsReducer),
        provideState('projectMilestones', projectMilestonesReducer),
        provideState('projectTimeEntries', projectTimeEntriesReducer),
        provideState('projectBoardSocket', projectBoardSocketReducer),
        provideState('backorders', backordersReducer),
        provideState('shop', shopReducer),
        provideState('adminArticleOrders', adminArticleOrdersReducer),
        provideEffects({
          loadShopArticles$,
          loadShopArticle$,
          loadShopPlanArticles$,
          loadArticleOrders$,
          loadArticleOrdersSummary$,
          placeArticleOrder$,
          cancelArticleOrder$,
          withdrawArticleOrder$,
          loadDeliveryAddresses$,
          mutateDeliveryAddress$,
        }),
        provideEffects(ADMIN_ARTICLE_ORDERS_EFFECTS),
        provideState(CART_FEATURE_KEY, cartReducer),
        provideEffects({
          connectCartSocket$,
          disconnectCartSocket$,
          loadCartOnConnect$,
          refreshCartOnFocus$,
          cartSocketUpdated$,
          reloadStaleCart$,
          loadCart$,
          loadCartSummary$,
          loadCartWhenPanelOpens$,
          loadCartWhenPageShown$,
          persistCartPanel$,
          addCartItem$,
          updateCartItem$,
          removeCartItem$,
          updateCart$,
          emptyCart$,
          applyCartPromotionCode$,
          removeCartPromotionCode$,
          checkoutCart$,
          reloadCartAfterCheckoutConflict$,
        }),
        provideState('shipments', shipmentsReducer),
        provideState('adminShipments', adminShipmentsReducer),
        provideEffects({
          loadShipments$,
          loadShipmentsSummary$,
          loadAdminShipments$,
          loadAdminShipmentsSummary$,
          loadShipmentCarriers$,
          mutateAdminShipment$,
          reloadAdminShipmentsAfterMutation$,
        }),
        provideState(ADMIN_SHIPPING_ZONES_FEATURE_KEY, adminShippingZonesReducer),
        provideEffects({
          loadAdminShippingZones$,
          createAdminShippingZone$,
          updateAdminShippingZone$,
          deleteAdminShippingZone$,
        }),
        provideState('adminBackorders', adminBackordersReducer),
        provideEffects({
          loadAdminBackorders$,
          loadAdminBackordersSummary$,
          reloadAdminBackordersAfterMutation$,
          mutateAdminBackorder$,
        }),
        provideState('customerProfile', customerProfileReducer),
        provideState(EMPLOYEE_PROFILE_FEATURE_KEY, employeeProfileReducer),
        provideEffects({ loadEmployeeProfile$, reloadEmployeeProfileAfterAdminChange$ }),
        provideState(NOTIFICATION_PREFERENCES_FEATURE_KEY, notificationPreferencesReducer),
        provideEffects({
          loadNotificationPreferences$,
          updateNotificationPreferences$,
          reloadNotificationPreferencesAfterFailure$,
        }),
        provideState('availability', availabilityReducer),
        provideState('subscriptionServerInfo', subscriptionServerInfoReducer),
        provideState('billingDashboardSocket', billingDashboardSocketReducer),
        provideEffects({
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
          loadProviderDetails$,
          loadServiceTypes$,
          loadServiceTypesBatch$,
          loadServiceType$,
          createServiceType$,
          updateServiceType$,
          deleteServiceType$,
          loadScripts$,
          loadScriptsBatch$,
          loadScript$,
          createScript$,
          updateScript$,
          deleteScript$,
          loadAddons$,
          loadAddonsBatch$,
          loadAddon$,
          createAddon$,
          updateAddon$,
          deleteAddon$,
          loadMeters$,
          loadMetersBatch$,
          loadMeter$,
          createMeter$,
          updateMeter$,
          deleteMeter$,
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
          ...contributorNgrx.effects,
          loadContributorNavigation$,
          refreshContributorNavigationOnServerEvent$,
          loadCustomerServices$,
          refreshCustomerServices$,
          refreshCustomerServicesOnChange$,
          subscribeBillingSubscriptionMeters$,
          unsubscribeBillingSubscriptionMeters$,
          loadServicePlans$,
          loadServicePlansBatch$,
          loadServicePlan$,
          createServicePlan$,
          updateServicePlan$,
          deleteServicePlan$,
          loadInvoices$,
          loadInvoicesSummary$,
          loadOpenOverdueInvoices$,
          loadHistoryInvoices$,
          createInvoice$,
          reloadInvoicesAfterCreate$,
          loadInvoiceDetails$,
          initiatePaymentRedirect$,
          loadBackorders$,
          retryBackorder$,
          cancelBackorder$,
          loadCustomerProfile$,
          updateCustomerProfile$,
          setupAutoBilling$,
          setupAutoBillingRedirect$,
          enableAutoBilling$,
          disableAutoBilling$,
          checkAvailability$,
          checkAvailabilityAlternatives$,
          previewPricing$,
          loadOverviewServerInfo$,
          reloadProvisioningAfterOrder$,
          startServer$,
          stopServer$,
          restartServer$,
          serverActionFailureToast$,
          connectBillingDashboardSocket$,
          disconnectBillingDashboardSocket$,
          connectBillingDashboardSocketFailureFallback$,
          billingDashboardSocketApplicationErrorFallback$,
          loadAdminBillingSummary$,
          billNow$,
          loadAdminOpenOverdue$,
          adminVoidInvoice$,
          adminMarkPaid$,
          adminMarkUnpaid$,
          loadAdminStatisticsSummary$,
          loadAdminStatisticsByProduct$,
          loadAdminStatisticsByCountry$,
          loadAdminStatisticsDunning$,
          loadAdminAuditLogs$,
          loadAdminInvoiceManager$,
          createManualInvoice$,
          updateManualInvoice$,
          issueManualInvoice$,
          deleteManualInvoice$,
          adminInvoiceManagerVoid$,
          adminInvoiceManagerSend$,
          adminInvoiceManagerMarkSent$,
          adminInvoiceManagerSendCreditNote$,
          adminInvoiceManagerMarkPaid$,
          adminInvoiceManagerMarkUnpaid$,
          adminInvoiceManagerWriteOff$,
          adminInvoiceManagerRefund$,
          loadAdminInvoiceSettlements$,
          loadAdminCustomerProfiles$,
          loadAdminCustomerProfileTrustScore$,
          recomputeAdminCustomerProfileTrustScore$,
          saveAdminCustomerProfileCustomData$,
          loadAdminSubscriptions$,
          adminCancelSubscription$,
          adminWithdrawSubscription$,
          adminInstantCancelSubscription$,
          adminResumeSubscription$,
          adminConfirmSubscription$,
          adminDeclineSubscription$,
          loadBillingCapabilities$,
          loadAdminDatevExports$,
          triggerDatevExport$,
          triggerDatevExportSuccessReload$,
          pollQueuedDatevExports$,
          expireQueuedDatevExports$,
          downloadDatevExport$,
          listAdminFileManagerDirectory$,
          refreshAdminFileManager$,
          downloadAdminFileManagerFile$,
          downloadAdminFileManagerArchive$,
          downloadAdminFileManagerByDocumentId$,
          verifyAdminFileManagerFile$,
          createAdminCustomerProfile$,
          updateAdminCustomerProfile$,
          deleteAdminCustomerProfile$,
          loadAdminSupplierProfiles$,
          createAdminSupplierProfile$,
          updateAdminSupplierProfile$,
          deleteAdminSupplierProfile$,
          saveAdminSupplierProfileCustomData$,
          loadAdminSupplierInvoiceSummary$,
          loadAdminSupplierInvoiceManager$,
          parseSupplierInvoiceDocument$,
          createSupplierInvoice$,
          updateSupplierInvoice$,
          issueSupplierInvoice$,
          deleteSupplierInvoice$,
          adminSupplierInvoiceManagerVoid$,
          adminSupplierInvoiceManagerMarkPaid$,
          adminSupplierInvoiceManagerMarkUnpaid$,
          loadAdminPromotions$,
          createAdminPromotion$,
          updateAdminPromotion$,
          deactivateAdminPromotion$,
          loadAdminPromotionRedemptions$,
          loadAdminDocumentBlocks$,
          loadAdminDocumentBlock$,
          createAdminDocumentBlock$,
          updateAdminDocumentBlock$,
          publishAdminDocumentBlock$,
          archiveAdminDocumentBlock$,
          loadAdminDocumentBlockVersions$,
          loadAdminDocumentTemplates$,
          loadAdminDocumentTemplate$,
          createAdminDocumentTemplate$,
          updateAdminDocumentTemplate$,
          publishAdminDocumentTemplate$,
          archiveAdminDocumentTemplate$,
          loadAdminDocumentTemplateVersions$,
          loadAdminDocuments$,
          loadAdminDocument$,
          createAdminDocument$,
          updateAdminDocument$,
          sendAdminDocument$,
          voidAdminDocument$,
          replaceAdminDocumentParty$,
          resendAdminDocumentInvitation$,
          addAdminDocumentLink$,
          removeAdminDocumentLink$,
          deliverAdminDocument$,
          deleteAdminDocument$,
          loadAdminOffers$,
          loadAdminOfferStatistics$,
          createAdminOffer$,
          updateAdminOffer$,
          deleteAdminOffer$,
          archiveAdminOffer$,
          sendAdminOffer$,
          markAdminOfferSent$,
          sendAdminOfferConfirmation$,
          issueAdminOfferHeldInvoice$,
          rescheduleAdminOfferHeldInvoice$,
          acceptAdminOffer$,
          declineAdminOffer$,
          revokeAdminOffer$,
          reloadAdminOfferStatisticsAfterMutation$,
          loadAdminOfferAuditLogs$,
          loadOffersSummary$,
          loadPendingOffers$,
          loadHistoryOffers$,
          loadOfferDetails$,
          acceptOffer$,
          declineOffer$,
          reloadOffersAfterResponse$,
          openDocumentSigning$,
          loadDocumentSigningSession$,
          requestDocumentSigningCode$,
          confirmDocumentSigning$,
          signDocument$,
          declineDocument$,
          uploadPaperSignature$,
          reloadDocumentSigningAfterAction$,
          loadDocumentsToSign$,
          loadDocuments$,
          loadDocumentDetail$,
          reloadDocumentsAfterSigning$,
          loadActivePromotions$,
          loadPromotionRedemptions$,
          validatePromotion$,
          redeemPromotion$,
          loadProjects$,
          loadProjectsCatalogSummary$,
          loadProjectDetail$,
          loadProjectSummary$,
          loadAdminProjects$,
          loadAdminProjectDetail$,
          createAdminProject$,
          updateAdminProject$,
          deleteAdminProject$,
          billProjectTime$,
          loadProjectTickets$,
          openProjectTicketDetail$,
          createProjectTicket$,
          updateProjectTicket$,
          deleteProjectTicket$,
          addProjectTicketComment$,
          loadProjectMilestones$,
          createProjectMilestone$,
          updateProjectMilestone$,
          lockProjectMilestone$,
          deleteProjectMilestone$,
          loadProjectTimeEntries$,
          loadProjectTicketTimeEntriesPage$,
          loadProjectTicketTimeEntriesOnDetailOpen$,
          reloadProjectTicketTimeEntriesPageAfterChange$,
          clearProjectTicketTimeEntriesOnDetailClose$,
          createProjectTimeEntry$,
          updateProjectTimeEntry$,
          deleteProjectTimeEntry$,
          connectProjectBoardSocket$,
          disconnectProjectBoardSocket$,
          restoreProjectBoardSocketProject$,
        }),
        provideMonacoEditor(),
      ],
    },
  ];
}
