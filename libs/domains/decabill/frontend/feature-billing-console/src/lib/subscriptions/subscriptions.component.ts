import { CommonModule, DatePipe } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  OnInit,
  signal,
  untracked,
  ViewChild,
  ViewContainerRef,
  ChangeDetectionStrategy,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import {
  AvailabilityService,
  BackordersFacade,
  CartFacade,
  CustomerProfileFacade,
  ServicePlansFacade,
  ServicePlansService,
  ServiceTypesFacade,
  ServiceTypesService,
  SubscriptionConfigChangeFacade,
  SubscriptionsFacade,
  SubscriptionServerInfoFacade,
  type BackorderResponse,
  type ScriptOrderField,
  type ConfigChangeEligibility,
  type ConfigChangeErrorCode,
  type ConfigChangeRequest,
  type AddCartPlanItemDto,
  CART_SECRET_PLACEHOLDER,
  type CartItem,
  type CustomerCurrencyBlocker,
  type CustomerProfileDto,
  type OrderProvisioningOption,
  type OsImage,
  formatOsImageLabel,
  type PlanAddonOptionDto,
  type AddonRequirement,
  type ChildAddonLink,
  type PricingPreviewResponse,
  type ProviderDetail,
  type ServicePlanResponse,
  type CustomerCloudAccountChoice,
  CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY,
  CustomerCloudAccountsService,
  type ShippingPreview,
  type ServiceTypeResponse,
  type ServerType,
  type ServiceSuspensionCause,
  type SubscriptionResponse,
  type SubscriptionItemResponse,
  type SubscriptionMeterSummary,
  formatBillingProviderLocationLabel,
  formatServerTypeOption,
  isNoneServiceTypeId,
  isSubscriptionItemDetailEligible,
  isAddonCompatibleWithProvider,
  normalizeAllowedProviders,
  selectableServerTypes,
  providerLocationCatalogFromList,
  resolveServiceDisplayLabel,
  resolveSubscriptionItemProvisioningDisplayStatus,
  BackordersService,
  SubscriptionsService,
  type ProviderLocationCatalog,
  ShipmentsFacade,
  ShopFacade,
  ShopService,
  LEGACY_DEFAULT_INTEGRATED_STACK_KEY,
  canonicalizeIntegratedProvisioningService,
  type ArticleOrder,
  type ArticleOrderLine,
  type ArticleOrderStatus,
  type DeliveryAddress,
  type ShopPlanArticles,
  fromNotificationRoutingForm,
  type NotificationRoutingForm,
  toNotificationRoutingForm,
  type CustomerReferenceItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcCheckPickerComponent,
  FpcCheckPickerMemo,
  FpcCheckPickerRowDirective,
  FpcFormCheckComponent,
  FpcLabelComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcConfirmDialogComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  fpcRunBulk,
  FpcSearchFieldComponent,
  FpcSectionContainerComponent,
  FpcTableRowDetailDirective,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcSpinnerComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcSummaryCardValueDirective,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcBadgeTone,
  type FpcTableState,
  FpcStepStripComponent,
  FpcStepStripDirective,
  FpcFormTextDirective,
  FpcItemCardComponent,
  FpcInputGroupComponent,
  FpcCollapsibleCardComponent,
} from '@forepath/shared/frontend/ui-components';
import {
  combineLatest,
  distinctUntilChanged,
  filter,
  firstValueFrom,
  interval,
  map,
  merge,
  pairwise,
  startWith,
  take,
  tap,
  withLatestFrom,
  type Subscription,
} from 'rxjs';

import {
  BILLING_COUNTRY_OPTIONS,
  DEFAULT_BILLING_COUNTRY_CODE,
  withOptionalCountry,
  type BillingCountryOption,
} from '../billing-country-options';
import {
  DEFAULT_BILLING_CURRENCY,
  formatBillingDate,
  formatBillingDateRange,
  formatBillingDateTime,
  formatBillingMoney,
} from '../billing-format';
import {
  BILLING_MODAL_TRANSITION_MS,
  restoreUnderlyingBillingModal,
  showBillingModal,
  watchBillingMutationModalClose,
  type BillingModalSwapState,
  swapToOverlayBillingModal,
} from '../billing-modal';
import {
  getBackorderStatusBadgeTone,
  getBackorderStatusLabel,
  getBillingIntervalDurationLabel,
  getBillingIntervalLabel,
  formatSubscriptionPriceCell,
  getMeterAggregatorLabel,
  getProfileCompleteLabel,
  getProviderDisplayName,
  getProvisioningStatusBadgeTone,
  getProvisioningStatusLabel,
  getSubscriptionStatusBadgeTone,
  getSubscriptionStatusLabel,
  getVatIdValidationStatusIconClass,
  getVatIdValidationStatusLabel,
  resolveNamedLabel,
} from '../billing-status-labels';
import { CartArticleThumbnailComponent } from '../cart/cart-article-thumbnail/cart-article-thumbnail.component';
import { collectOrderPlanFields } from '../contributors/contributor-ui.registry';
import type {
  OrderPlanFields,
  OrderPlanFieldsContext,
  OrderPlanFieldsState,
} from '../contributors/contributor-ui.types';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from '../contributors/first-party-contributor-ui.modules';
import {
  formatCustomerMeterPrice,
  formatCustomerPrice,
  priceUnavailableHint,
  priceUnavailableLabel,
} from '../customer-price.util';
import { CustomerReferenceDialogsComponent } from '../customer-references/customer-reference-dialogs/customer-reference-dialogs.component';
import { CustomerReferencesRegistryComponent } from '../customer-references/customer-references-registry/customer-references-registry.component';
import { CustomerReferencesSummaryComponent } from '../customer-references/customer-references-summary/customer-references-summary.component';
import { StandingReferenceFieldsComponent } from '../customer-references/standing-reference-fields/standing-reference-fields.component';
import { SubscriptionReferencesModalComponent } from '../customer-references/subscription-references-modal/subscription-references-modal.component';
import { DeliveryPreferenceFieldComponent } from '../document-delivery/delivery-preference-field/delivery-preference-field.component';
import {
  consoleOutputLanguage,
  OutputLanguageFieldComponent,
} from '../document-delivery/output-language-field/output-language-field.component';
import { isDomainPlan } from '../domain-plan.util';
import { EinvoiceSettingsFieldsComponent } from '../einvoice/einvoice-settings-fields/einvoice-settings-fields.component';
import { einvoiceSettingsPayload, isEinvoiceEndpointValid } from '../einvoice/einvoice-settings.util';
import { formatInventoryQuantity, INVENTORY_REQUEST_STATUS_LABELS } from '../inventory/inventory-labels';
import { NotificationRoutingFieldsComponent } from '../notification-routing/notification-routing-fields/notification-routing-fields.component';
import { requiredNumberInput } from '../optional-number-input.util';
import { resolvePlanCustomerPrice } from '../plan-customer-price.util';
import {
  customerCloudPriceDiffers,
  filterCloudAccountChoices,
  planAllowsCustomerCloud,
  planRequiresCustomerCloud,
  resolveCloudAccountSelection,
} from '../plan-order-configurator/customer-cloud-order.util';
import {
  orderAddonLockHint,
  resolveOrderAddonState,
  switchProvisioningOptionPicks,
  syncOrderAddonConfigs,
  visibleOrderAddonOptions,
} from '../plan-order-configurator/order-addon-state.util';
import {
  addonFitsAnyOrderOsImage,
  attachOrderOsImage,
  effectiveOrderOsImage,
  hasOrderOsImageFor,
  isOrderOsImageSelectionEnabled,
  resolveOrderOsImages,
  type OrderOsImageContext,
  type OrderOsImageResolution,
} from '../plan-order-configurator/order-os-image.util';
import {
  offeredRegions,
  selectableOrderProviders,
  serverTypesDependOnRegion,
} from '../plan-order-configurator/order-provider.util';
import {
  buildOrderAuthProviderConfig,
  createDefaultOidcOrderConfig,
  createDefaultSamlOrderConfig,
  attachCustomerCloudAccount,
  isOrderAuthMethodSupported,
  orderStackReadsField,
  supportedOrderAuthMethod,
  type IntegratedOrderAuthMethod,
  type IntegratedOrderOidcConfig,
  type IntegratedOrderSamlConfig,
} from '../plan-order-configurator/plan-order-requested-config.util';
import { PricingTotalsSummaryComponent } from '../pricing-totals-summary/pricing-totals-summary.component';
import {
  buildPricingTotalsSummary,
  formatPricingCurrencyAmount,
  type PricingTotalsLeadingRow,
  type PricingTotalsSummary,
} from '../pricing-totals-summary/pricing-totals.util';
import { addonPickerItems, pickById } from '../shared/addon-picker-items';
import {
  BillingCurrencyFieldComponent,
  billingCurrencyLockedLabel,
} from '../shared/billing-currency-field/billing-currency-field.component';
import {
  dbBulkSummary,
  dbCopyIdItem,
  DB_DL_CHANGE_PLAN,
  DB_DL_RESUME,
  DB_DL_WITHDRAW,
  DB_DL_CANCEL_SUBSCRIPTION,
  DB_DL_RETRY,
} from '../shared/data-list';
import { watchMutationFeedback } from '../shared/mutation-feedback';
import { dbPagerTotal, dbServerPaging } from '../shared/server-paging';
import { ServiceNameComponent } from '../shared/service-name/service-name.component';
import {
  canRenameService,
  renameServiceMenuItem,
  ServiceRenameComponent,
} from '../shared/service-rename/service-rename.component';
import { suspendedServiceMessage } from '../shared/service-suspension';
import { backorderState, provisioningState, subscriptionState } from '../shared/table-states';
import { CustomerShipmentsTabComponent } from '../shipments/customer-shipments-tab/customer-shipments-tab.component';
import { ArticleOrderModalComponent } from '../shop/article-order-modal/article-order-modal.component';
import { DeliveryAddressLinesComponent } from '../shop/delivery-address-lines/delivery-address-lines.component';
import { DeliveryAddressesModalComponent } from '../shop/delivery-addresses-modal/delivery-addresses-modal.component';
import { PlanGoodsListComponent } from '../shop/plan-goods-list/plan-goods-list.component';
import { ServicePlanCoverComponent } from '../shop/service-plan-cover/service-plan-cover.component';
import { ShippingPreviewComponent } from '../shop/shipping-preview/shipping-preview.component';
import {
  formatArticleOrderWithdrawalResult,
  getArticleOrderLineShippedLabel,
  getArticleOrderLineWithdrawnLabel,
  getArticleOrderStatusBadgeTone,
  getArticleOrderStatusLabel,
  isArticleOrderCancellable,
  isArticleOrderWithdrawable,
} from '../shop/shop-labels';
import { orderStartPriceRows, planStartPriceNote, type StartPriceRow } from '../start-price.util';

import {
  collectSecretPlaceholderPaths,
  integratedOrderFormFromRequestedConfig,
  productConfigFieldsOfRequestedConfig,
  restoreSecretPlaceholders,
  stripSecretPlaceholders,
} from './cart-plan-prefill.util';
import {
  addConfigChangeAddon,
  configChangeAddonLocks,
  removeConfigChangeAddon,
} from './config-change-addon-selection.util';
import { matchesOrderPlanType, orderPlanTypeOptions, resolveOrderPlanType } from './order-plan-type-filter.util';
import {
  ORDER_SELECTION_QUERY_PARAMS,
  orderSelectionFromQueryParams,
  type OrderSelectionFromUrl,
} from './order-selection-query.util';
import { OrderTypeModalComponent, type OrderTypeChoice } from './order-type-modal/order-type-modal.component';

/** Routed tabs of the Orders page (route data `ordersTab`). */
type CustomerPlansMobilePanel = 'subscriptions' | 'articles' | 'backorders' | 'shipments';

const ORDERS_TABS: readonly CustomerPlansMobilePanel[] = ['subscriptions', 'articles', 'backorders', 'shipments'];

function ordersTabFromRoute(route: ActivatedRoute): CustomerPlansMobilePanel {
  const tab = route.snapshot?.data?.['ordersTab'] as CustomerPlansMobilePanel | undefined;

  return tab && ORDERS_TABS.includes(tab) ? tab : 'subscriptions';
}

/** Backorders tab: plan backorders and backordered article orders in one table. */
type CombinedBackorderRow =
  | { kind: 'plan'; id: string; backorder: BackorderResponse }
  | { kind: 'article'; id: string; order: ArticleOrder };

/** State column of an article order (status label and tone from the shop labels). */
function articleOrderState(status: ArticleOrderStatus | string | null | undefined): FpcTableState {
  const icons: Record<string, string> = {
    pending_confirmation: 'hourglass-split',
    backordered: 'box-seam',
    confirmed: 'check2-circle',
    shipped: 'truck',
    partially_rejected: 'exclamation-triangle-fill',
    declined: 'x-circle',
    cancelled: 'slash-circle',
    withdrawn: 'box-arrow-left',
  };

  return {
    label: getArticleOrderStatusLabel(status),
    tone: getArticleOrderStatusBadgeTone(status),
    icon: icons[status ?? ''],
  };
}

/**
 * State column of an article order line (status of its withdrawal request, `shipped` once in a dispatched shipment;
 * none before confirmation).
 */
function articleOrderLineState(status: string | null | undefined): FpcTableState {
  switch (status) {
    case 'pending':
      return { label: INVENTORY_REQUEST_STATUS_LABELS.pending, tone: 'warning', icon: 'hourglass-split' };
    case 'accepted':
      return { label: getArticleOrderLineWithdrawnLabel(), tone: 'info', icon: 'box-arrow-up' };
    case 'shipped':
      return { label: getArticleOrderLineShippedLabel(), tone: 'success', icon: 'truck' };
    case 'rejected':
      return { label: INVENTORY_REQUEST_STATUS_LABELS.rejected, tone: 'danger', icon: 'x-circle' };
    case 'cancelled':
      return { label: getArticleOrderStatusLabel('cancelled'), tone: 'neutral', icon: 'slash-circle' };
    default:
      return {
        label: $localize`:@@featureShop-fulfillmentNotStarted:Not started`,
        tone: 'neutral',
        icon: 'circle',
      };
  }
}

type AutoBillingSetupFeedback = 'waiting' | 'confirmed' | 'canceled';

type OrderWizardStepId = 'plan' | 'fields' | 'infrastructure' | 'configuration' | 'summary';

/** Plans per page of the plan order catalog (same as the article catalog). */
const PLAN_CATALOG_PAGE_SIZE = 24;

type OrderWizardStep = {
  id: OrderWizardStepId;
  label: string;
};

type ConfigChangeWizardStepId = 'serverType' | 'addons' | 'summary';

type ConfigChangeWizardStep = {
  id: ConfigChangeWizardStepId;
  label: string;
};

/** Usage meter of a subscription with the subscription currency (charges are in it). */
type SubscriptionMeterRow = SubscriptionMeterSummary & { currency?: string };

@Component({
  selector: 'framework-billing-subscriptions',
  standalone: true,
  imports: [
    FpcTableCellDirective,
    ServiceNameComponent,
    ServiceRenameComponent,
    OutputLanguageFieldComponent,
    FpcInputGroupComponent,
    CustomerReferencesSummaryComponent,
    SubscriptionReferencesModalComponent,
    CustomerReferencesRegistryComponent,
    CustomerReferenceDialogsComponent,
    StandingReferenceFieldsComponent,
    NotificationRoutingFieldsComponent,
    FpcCollapsibleCardComponent,
    FpcItemCardComponent,
    FpcCheckPickerComponent,
    FpcCheckPickerRowDirective,
    FpcLabelComponent,
    DeliveryAddressLinesComponent,
    EinvoiceSettingsFieldsComponent,
    DeliveryPreferenceFieldComponent,
    BillingCurrencyFieldComponent,
    FpcFormTextDirective,
    FpcStepStripComponent,
    FpcStepStripDirective,
    CommonModule,
    FormsModule,
    RouterLink,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcConfirmDialogComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSectionContainerComponent,
    FpcTableRowDetailDirective,
    FpcSpinnerComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcSummaryCardValueDirective,
    FpcTabComponent,
    FpcTabGroupComponent,
    PricingTotalsSummaryComponent,
    ArticleOrderModalComponent,
    CartArticleThumbnailComponent,
    FpcSearchFieldComponent,
    PlanGoodsListComponent,
    ServicePlanCoverComponent,
    ShippingPreviewComponent,
    OrderTypeModalComponent,
    CustomerShipmentsTabComponent,
    DeliveryAddressesModalComponent,
  ],
  providers: [DatePipe],
  templateUrl: './subscriptions.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './subscriptions.component.scss',
})
export class SubscriptionsComponent implements OnInit {
  readonly addonSearchPlaceholder = $localize`:@@featureSubscriptions-addonsSearch:Search add-ons`;
  readonly addonNoMatchesText = $localize`:@@featureSubscriptions-addonsNoMatches:No add-ons match your search`;
  readonly pickById = pickById;
  private readonly addonPickerMemo = new FpcCheckPickerMemo();

  orderAddonPickerItems() {
    return this.addonPickerMemo.stable('order', addonPickerItems(this.visibleOrderAddons()));
  }

  orderAddonPickerSelectedIds(): string[] {
    return this.addonPickerMemo.stable(
      'order:selected',
      this.visibleOrderAddons()
        .filter((addon) => this.isOrderAddonSelected(addon.id))
        .map((addon) => addon.id),
    );
  }

  configChangeAddonPickerItems() {
    return this.addonPickerMemo.stable('configChange', addonPickerItems(this.configChangeAddonOptions()));
  }

  configChangeAddonPickerSelectedIds(): string[] {
    return this.addonPickerMemo.stable(
      'configChange:selected',
      this.configChangeAddonOptions()
        .filter((addon) => this.isConfigChangeAddonSelected(addon.id))
        .map((addon) => addon.id),
    );
  }

  /** Active routed tab (Orders page): from the route data, set at once on a tab change (navigation follows). */
  readonly mobilePanel = signal<CustomerPlansMobilePanel>(ordersTabFromRoute(inject(ActivatedRoute)));
  readonly orderPlanModalOpen = signal(false);
  readonly modifyConfigModalOpen = signal(false);
  readonly cancelSubscriptionModalOpen = signal(false);
  readonly withdrawSubscriptionModalOpen = signal(false);
  readonly resumeConfirmModalOpen = signal(false);
  readonly cancelBackorderModalOpen = signal(false);
  readonly editProfileModalOpen = signal(false);
  /** Reference registry card: open state kept across the dialog swap (the profile modal re-renders its content). */
  readonly referenceRegistryOpen = signal(false);
  readonly referenceRegistryReload = signal(0);
  readonly referenceCreateOpen = signal(false);
  readonly referenceDetailsOpen = signal(false);
  readonly referenceDetailsItem = signal<CustomerReferenceItem | null>(null);
  private readonly referenceDialogSwap: BillingModalSwapState = { suspended: false };

  @ViewChild('orderPlanModalScroll') private orderPlanModalScroll?: ElementRef<HTMLElement>;
  /** Dialogs of contributed plan fields open here, next to the wizard. */
  @ViewChild('orderDialogHost', { read: ViewContainerRef, static: true }) private orderDialogHost!: ViewContainerRef;
  @ViewChild('modifyConfigModalScroll') private modifyConfigModalScroll?: ElementRef<HTMLElement>;

  private readonly subscriptionsFacade = inject(SubscriptionsFacade);
  private readonly configChangeFacade = inject(SubscriptionConfigChangeFacade);
  private readonly serverInfoFacade = inject(SubscriptionServerInfoFacade);
  private readonly servicePlansFacade = inject(ServicePlansFacade);
  private readonly servicePlansService = inject(ServicePlansService);
  private readonly cloudAccountsService = inject(CustomerCloudAccountsService);
  private readonly serviceTypesFacade = inject(ServiceTypesFacade);
  private readonly serviceTypesService = inject(ServiceTypesService);
  private readonly availabilityService = inject(AvailabilityService);
  private readonly backordersFacade = inject(BackordersFacade);
  private readonly customerProfileFacade = inject(CustomerProfileFacade);
  private readonly cartFacade = inject(CartFacade);
  private readonly environment = inject<Environment>(ENVIRONMENT);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly subscriptions$ = this.subscriptionsFacade.getSubscriptions$();
  readonly subscriptions = toSignal(this.subscriptionsFacade.getSubscriptions$(), {
    initialValue: [] as SubscriptionResponse[],
  });
  readonly subscriptionsLoading$ = this.subscriptionsFacade.getSubscriptionsLoading$();
  readonly subscriptionsSummaryLoading$ = this.subscriptionsFacade.getSubscriptionsSummaryLoading$();
  readonly subscriptionsError$ = this.subscriptionsFacade.getSubscriptionsError$();
  readonly subscriptionsMutationError$ = this.subscriptionsFacade.getSubscriptionsMutationError$();
  readonly subscriptionsHasMore = toSignal(this.subscriptionsFacade.getHasMore$(), { initialValue: false });
  private readonly shopFacade = inject(ShopFacade);
  private readonly shipmentsFacade = inject(ShipmentsFacade);
  private readonly shopService = inject(ShopService);
  /** Search + page + page size → `GET /subscriptions?limit&offset&search` (replace-page; the API has no total). */
  readonly paging = dbServerPaging(
    (query) => {
      if (untracked(this.mobilePanel) !== 'subscriptions') return;

      this.subscriptionsFacade.loadSubscriptions({
        search: query.search,
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      });
    },
    { url: 'sub-' },
  );
  /** Article orders tab → `GET /article-orders?limit&offset&search` (replace-page with total). */
  readonly articleOrdersPaging = dbServerPaging(
    (query) => {
      if (untracked(this.mobilePanel) !== 'articles') return;

      this.shopFacade.loadOrders({
        search: query.search,
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      });
    },
    { url: 'ao-' },
  );
  /**
   * Backorders tab: plan backorders (`GET /backorders?status=pending,retrying,fulfilling`) and backordered article
   * orders (`GET /article-orders?status=backordered`) in one client-paged table (both capped at the API maximum of 100;
   * pending backorders stay few). A retry queues a plan backorder (`retrying`); the retry job claims it (`fulfilling`).
   */
  readonly backordersSearch = signal('');
  readonly backordersPage = signal(1);
  readonly backordersPageSize = signal(25);
  readonly articleBackorders = signal<ArticleOrder[]>([]);
  readonly articleBackordersLoading = signal(false);
  private articleBackordersSubscription: Subscription | null = null;
  private readonly subscriptionsService = inject(SubscriptionsService);
  private readonly backordersService = inject(BackordersService);

  readonly subscriptionsLabel = $localize`:@@featureSubscriptions-laneTitle:Subscriptions`;
  readonly searchSubscriptionsLabel = $localize`:@@featureSubscriptions-searchSubscriptions:Search subscriptions`;
  readonly searchBackordersLabel = $localize`:@@featureSubscriptions-searchBackorders:Search backorders`;
  readonly servicesLabel = $localize`:@@featureSubscriptions-services:Services`;
  readonly usageMetersLabel = $localize`:@@featureSubscriptions-usageMeters:Usage meters`;
  readonly resumeLabel = $localize`:@@featureSubscriptions-resumeButtonTitle:Resume subscription`;
  readonly retryBackorderLabel = $localize`:@@featureSubscriptions-retryButtonTitle:Retry backorder`;
  readonly articleOrdersLabel = $localize`:@@featureShop-articleOrders:Goods`;
  readonly searchArticleOrdersLabel = $localize`:@@featureShop-searchArticleOrders:Search article orders`;
  readonly orderLinesLabel = $localize`:@@featureShop-orderLines:Order lines`;
  readonly orderArticlesLabel = $localize`:@@featureShop-orderArticlesButton:Order articles`;
  readonly deliveryAddressLabel = $localize`:@@featureShop-deliveryAddress:Delivery address`;
  readonly openArticleOrdersLabel = $localize`:@@featureShop-summaryOpenArticleOrders:Open article orders`;
  readonly shipmentsInTransitLabel = $localize`:@@featureShipments-summaryInTransit:Shipments in transit`;
  readonly activeSubscriptionsLabel = $localize`:@@featureSubscriptions-summaryActiveSubscriptions:Active subscriptions`;

  /** Subscriptions: State · Subscription · number · period · next billing · price; services + meters in the row detail. */
  readonly subscriptionColumns: FpcTableColumn<SubscriptionResponse>[] = [
    {
      id: 'status',
      label: $localize`:@@featureSubscriptions-colStatus:Status`,
      type: 'state',
      state: (sub) =>
        this.showProvisioningStatusBadge(sub.id)
          ? provisioningState(this.provisioningStatusForSubscription(sub.id))
          : subscriptionState(sub.status),
    },
    {
      id: 'subscription',
      label: $localize`:@@featureSubscriptions-colSubscription:Subscription`,
      value: (sub) => this.subscriptionDisplayTitle(sub, this.servicePlans()),
      required: true,
      priority: 1,
    },
    {
      id: 'number',
      label: $localize`:@@featureAdminSubscriptions-colNumber:Number`,
      value: (sub) => sub.number ?? '',
      priority: 2,
    },
    {
      id: 'period',
      label: $localize`:@@featureAdminSubscriptions-colPeriod:Period`,
      value: (sub) => this.formatSubscriptionPeriod(sub),
      priority: 3,
    },
    {
      id: 'nextBilling',
      label: $localize`:@@featureAdminSubscriptions-colNextBilling:Next billing`,
      value: (sub) => this.formatDate(sub.nextBillingAt),
      priority: 2,
    },
    {
      id: 'price',
      label: $localize`:@@featureAdminSubscriptions-colPrice:Price`,
      value: (sub) => this.formatSubscriptionPeriodPrice(sub, this.servicePlans()),
      align: 'end',
      priority: 1,
    },
  ];

  /** Usage meters (row detail): Meter · value · included / billable · charge. */
  readonly meterColumns: FpcTableColumn<SubscriptionMeterRow>[] = [
    {
      id: 'meter',
      label: $localize`:@@featureAdminSubscriptions-colMeter:Meter`,
      value: (meter) => meter.name,
      required: true,
      priority: 1,
    },
    {
      id: 'value',
      label: $localize`:@@featureAdminSubscriptions-colValue:Value`,
      value: (meter) => this.formatMeterValue(meter),
      align: 'end',
      priority: 1,
    },
    {
      id: 'details',
      label: $localize`:@@featureAdminSubscriptions-colBilling:Billing`,
      value: (meter) => this.formatMeterBillingDetails(meter),
      priority: 2,
    },
    {
      id: 'charge',
      label: $localize`:@@featureAdminSubscriptions-colCharge:Estimated charge`,
      value: (meter) => this.formatMeterCharge(meter.estimatedChargeNet, meter.currency),
      align: 'end',
      priority: 1,
    },
  ];
  readonly meterRowId = (meter: SubscriptionMeterRow): string =>
    `${meter.meterId}:${meter.attachmentType}:${meter.addonId ?? ''}`;

  /** Pending backorders: State · Order · price. */
  readonly backorderColumns: FpcTableColumn<BackorderResponse>[] = [
    {
      id: 'status',
      label: $localize`:@@featureSubscriptions-colStatus:Status`,
      type: 'state',
      state: (bo) => backorderState(bo.status),
    },
    {
      id: 'order',
      label: $localize`:@@featureSubscriptions-colOrder:Order`,
      value: (bo) => this.backorderDisplayTitle(bo, this.servicePlans()),
      required: true,
      priority: 1,
    },
    {
      id: 'price',
      label: $localize`:@@featureAdminSubscriptions-colPrice:Price`,
      value: (bo) => this.formatBackorderPeriodPrice(bo, this.servicePlans()),
      align: 'end',
      priority: 1,
    },
  ];

  /** Article orders: State, order number, date, articles, total (net); lines and delivery address in the row detail. */
  readonly articleOrderColumns: FpcTableColumn<ArticleOrder>[] = [
    {
      id: 'status',
      label: $localize`:@@featureSubscriptions-colStatus:Status`,
      type: 'state',
      state: (order) => articleOrderState(order.status),
    },
    {
      id: 'number',
      label: $localize`:@@featureShop-colOrderNumber:Order number`,
      value: (order) => order.orderNumber,
      required: true,
      priority: 1,
    },
    {
      id: 'date',
      label: $localize`:@@featureShop-colOrderDate:Date`,
      value: (order) => this.formatDate(order.createdAt),
      priority: 2,
    },
    {
      id: 'articles',
      label: $localize`:@@featureShop-colArticles:Articles`,
      value: (order) => this.articleOrderArticlesText(order),
      priority: 1,
    },
    {
      id: 'total',
      label: $localize`:@@featureShop-colTotalNet:Total (net)`,
      value: (order) => formatBillingMoney(order.totalNet, order.currency),
      align: 'end',
      priority: 1,
    },
  ];

  /** Backorders tab (plans and article orders): State, type, order, price. */
  readonly combinedBackorderColumns: FpcTableColumn<CombinedBackorderRow>[] = [
    {
      id: 'status',
      label: $localize`:@@featureSubscriptions-colStatus:Status`,
      type: 'state',
      state: (row) =>
        row.kind === 'plan' ? backorderState(row.backorder.status) : articleOrderState(row.order.status),
    },
    {
      id: 'type',
      label: $localize`:@@featureShop-colType:Type`,
      value: (row) =>
        row.kind === 'plan'
          ? $localize`:@@featureShop-backorderTypePlan:Plan`
          : $localize`:@@featureShop-backorderTypeArticles:Articles`,
      priority: 2,
    },
    {
      id: 'order',
      label: $localize`:@@featureSubscriptions-colOrder:Order`,
      value: (row) =>
        row.kind === 'plan'
          ? this.backorderDisplayTitle(row.backorder, this.servicePlans())
          : this.articleOrderArticlesText(row.order),
      required: true,
      priority: 1,
    },
    {
      id: 'number',
      label: $localize`:@@featureShop-colOrderNumber:Order number`,
      value: (row) => (row.kind === 'article' ? row.order.orderNumber : ''),
      priority: 3,
    },
    {
      id: 'price',
      label: $localize`:@@featureAdminSubscriptions-colPrice:Price`,
      value: (row) =>
        row.kind === 'plan'
          ? this.formatBackorderPeriodPrice(row.backorder, this.servicePlans())
          : formatBillingMoney(row.order.totalNet, row.order.currency),
      align: 'end',
      priority: 1,
    },
  ];
  readonly combinedBackorderRowId = (row: CombinedBackorderRow): string => row.id;

  readonly expandedSubscriptionId = signal<string | null>(null);
  readonly expandedArticleOrderId = signal<string | null>(null);
  readonly selectedSubscriptions = signal<readonly string[]>([]);
  readonly selectedBackorders = signal<readonly string[]>([]);
  readonly resumableSelection = computed(() => {
    const ids = new Set(this.selectedSubscriptions());

    return this.subscriptions().filter(
      (sub) => ids.has(sub.id) && sub.status === 'pending_cancel' && !this.suspensionCauses()[sub.id],
    );
  });

  /** Suspension cause per subscription (tracked service); suspended services reject every customer action. */
  readonly suspensionCauses = toSignal(this.serverInfoFacade.getSuspensionCauseBySubscriptionId$(), {
    initialValue: {} as Record<string, ServiceSuspensionCause | null>,
  });

  readonly subscriptionMenu = (sub: SubscriptionResponse): FpcMenuItem[] => {
    const cause = this.suspensionCauses()[sub.id] ?? null;
    // Suspended: modify and resume stay visible but disabled, with the reason as tooltip. Cancel and withdraw remain
    // available (contract rights of the customer).
    const locked = cause ? { disabled: true, title: suspendedServiceMessage(cause) } : {};

    return [
      ...(this.canModifyConfiguration(sub)
        ? [{ id: 'modify', label: DB_DL_CHANGE_PLAN, icon: 'arrow-down-up', ...locked }]
        : []),
      ...(sub.status === 'pending_cancel'
        ? [{ id: 'resume', label: DB_DL_RESUME, icon: 'arrow-counterclockwise', ...locked }]
        : []),
      ...(sub.withdrawalEligibility?.canWithdraw
        ? [
            {
              id: 'withdraw',
              label: DB_DL_WITHDRAW,
              icon: 'box-arrow-left',
              danger: true,
              dividerBefore: true,
            },
          ]
        : []),
      ...(sub.status === 'active' || sub.status === 'pending_confirmation'
        ? [{ id: 'cancel', label: DB_DL_CANCEL_SUBSCRIPTION, icon: 'x-circle', danger: true }]
        : []),
      ...(sub.status !== 'canceled' ? [{ id: 'references', label: this.referencesMenuLabel, icon: 'tag' }] : []),
      dbCopyIdItem(),
    ];
  };
  readonly referencesMenuLabel = $localize`:@@featureCustomerReferences-menuReferences:References`;
  /** Subscription whose references are edited (references of its future invoices). */
  readonly referencesSubscription = signal<SubscriptionResponse | null>(null);
  readonly referencesModalOpen = signal(false);
  readonly ownReferences = { kind: 'customer' } as const;

  openReferencesModal(sub: SubscriptionResponse): void {
    this.referencesSubscription.set(sub);
    this.referencesModalOpen.set(true);
  }

  isSubscriptionSuspended(sub: SubscriptionResponse): boolean {
    return !!this.suspensionCauses()[sub.id];
  }

  readonly backorderMenu = (): FpcMenuItem[] => [
    { id: 'retry', label: DB_DL_RETRY, icon: 'arrow-repeat' },
    { id: 'withdraw-order', label: DB_DL_WITHDRAW, icon: 'box-arrow-left', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  readonly articleOrderMenu = (order: ArticleOrder): FpcMenuItem[] => [
    // Statutory withdrawal (until fulfilment started) and the pre-invoice cancellation are separate rights: both show
    // when both apply.
    ...(isArticleOrderWithdrawable(order)
      ? [
          {
            id: 'withdraw-article-order',
            label: $localize`:@@featureShop-withdrawOrder:Withdraw order`,
            icon: 'box-arrow-left',
            danger: true,
          },
        ]
      : []),
    ...(isArticleOrderCancellable(order.status, order.invoiceId)
      ? [
          {
            id: 'cancel-order',
            label: $localize`:@@featureShop-cancelOrder:Cancel order`,
            icon: 'x-circle',
            danger: true,
          },
        ]
      : []),
    dbCopyIdItem(),
  ];

  readonly combinedBackorderMenu = (row: CombinedBackorderRow): FpcMenuItem[] =>
    row.kind === 'plan' ? this.backorderMenu() : this.articleOrderMenu(row.order);
  readonly subscriptionsCreating$ = this.subscriptionsFacade.getSubscriptionsCreating$();
  readonly subscriptionsCreating = toSignal(this.subscriptionsFacade.getSubscriptionsCreating$(), {
    initialValue: false,
  });
  readonly subscriptionsCanceling$ = this.subscriptionsFacade.getSubscriptionsCanceling$();
  readonly subscriptionsWithdrawing$ = this.subscriptionsFacade.getSubscriptionsWithdrawing$();
  readonly subscriptionsResuming$ = this.subscriptionsFacade.getSubscriptionsResuming$();
  readonly backordersCanceling$ = this.backordersFacade.getBackordersCanceling$();
  readonly provisioningStatusBySubscriptionId = toSignal(
    this.serverInfoFacade.getProvisioningStatusBySubscriptionId$(),
    {
      initialValue: {} as Record<string, string>,
    },
  );

  readonly activeSubscriptionsCount = computed(
    () => this.subscriptions().filter((sub) => sub.status === 'active').length,
  );
  /** KPI totals frozen while a list search is active so the summary bar does not flicker/reload. */
  readonly summarySubscriptionsTotal = signal(0);
  readonly summaryActiveCount = signal(0);
  readonly summaryBackordersCount = signal(0);
  /** Pager total from the summary (the list API has no count; D4 / DB-26). 0 = not loaded yet. */
  readonly subscriptionsTotal = computed(() =>
    dbPagerTotal(this.paging.search(), this.summarySubscriptionsTotal() > 0 ? this.summarySubscriptionsTotal() : null),
  );
  readonly pageTitle = $localize`:@@featureShop-ordersPageTitle:Orders`;

  readonly orderPlanAriaLabel = $localize`:@@featureSubscriptions-orderPlanButton:Order`;
  readonly summaryTotalLabel = $localize`:@@featureSubscriptions-summaryTotal:Subscriptions`;
  readonly summaryActiveLabel = $localize`:@@featureSubscriptions-summaryActive:Active`;
  readonly customerProfileLabel = $localize`:@@featureSubscriptions-customerProfile:Billing profile`;
  readonly backordersLabel = $localize`:@@featureSubscriptions-backorders:Pending backorders`;
  readonly isCustomerProfileComplete = toSignal(this.customerProfileFacade.isCustomerProfileComplete$(), {
    initialValue: false,
  });

  readonly servicePlans$ = this.servicePlansFacade.getActiveServicePlans$();
  readonly servicePlans = toSignal(this.servicePlansFacade.getActiveServicePlans$(), {
    initialValue: [] as ServicePlanResponse[],
  });
  readonly servicePlansLoading$ = this.servicePlansFacade.getServicePlansLoading$();
  readonly providerDetails$ = this.serviceTypesFacade.getProviderDetails$();
  private readonly providerDetails = toSignal(this.providerDetails$, { initialValue: [] as ProviderDetail[] });
  readonly serviceTypes = toSignal(this.serviceTypesFacade.getServiceTypes$(), {
    initialValue: [] as ServiceTypeResponse[],
  });

  readonly pendingBackorders$ = this.backordersFacade.getPendingBackorders$();
  readonly backorders = toSignal(this.backordersFacade.getPendingBackorders$(), {
    initialValue: [] as BackorderResponse[],
  });
  readonly backordersHasMore = toSignal(this.backordersFacade.getBackordersHasMore$(), { initialValue: false });
  readonly backordersLoading$ = this.backordersFacade.getBackordersLoading$();
  readonly backordersError$ = this.backordersFacade.getBackordersError$();
  readonly backordersMutationError$ = this.backordersFacade.getBackordersMutationError$();

  readonly articleOrders = toSignal(this.shopFacade.orders$, { initialValue: [] as ArticleOrder[] });
  readonly articleOrdersTotal = toSignal(this.shopFacade.ordersTotal$, { initialValue: 0 });
  readonly articleOrdersLoading$ = this.shopFacade.ordersLoading$;
  readonly articleOrdersError$ = this.shopFacade.ordersError$;
  readonly articleOrdersMutationError$ = this.shopFacade.ordersMutationError$;
  readonly articleOrdersCanceling$ = this.shopFacade.canceling$;
  readonly articleOrdersWithdrawing$ = this.shopFacade.withdrawing$;
  readonly articleOrdersSummary = toSignal(this.shopFacade.ordersSummary$, { initialValue: null });
  readonly shipmentsSummary = toSignal(this.shipmentsFacade.summary$, { initialValue: null });
  /** `GET /shipments/summary` failed: the card shows a dash instead of spinning. */
  readonly shipmentsSummaryFailed = toSignal(this.shipmentsFacade.summaryFailed$, { initialValue: false });
  readonly deliveryAddresses = toSignal(this.shopFacade.deliveryAddresses$, {
    initialValue: [] as DeliveryAddress[],
  });
  readonly deliveryAddressesComplete = toSignal(this.shopFacade.deliveryAddressesComplete$, { initialValue: false });
  readonly deliveryAddressesLoaded = toSignal(this.shopFacade.deliveryAddressesLoaded$, { initialValue: false });
  readonly deliveryAddressesLoading = toSignal(this.shopFacade.deliveryAddressesLoading$, { initialValue: false });

  readonly articleOrderModalOpen = signal(false);
  /** "What would you like to order?" (services or goods), opened by the dashboard's order button. */
  readonly orderTypeModalOpen = signal(false);
  /**
   * The modal the order type chooser opened: closing it by hand (close button, Escape, backdrop) goes back to the
   * chooser. Opening any of these modals directly resets it; adding to the cart closes programmatically (no return).
   */
  private orderTypeReturn: OrderTypeChoice | null = null;
  readonly deliveryAddressesModalOpen = signal(false);
  readonly cancelArticleOrderModalOpen = signal(false);
  articleOrderToCancel: ArticleOrder | null = null;
  readonly withdrawArticleOrderModalOpen = signal(false);
  articleOrderToWithdraw: ArticleOrder | null = null;
  /** What the last withdrawal did (voided invoice, credit notes, refund), shown above the tables until dismissed. */
  /** The plan order wizard is swapped away while the delivery address manager is open on top of it. */
  private readonly orderModalSwap: BillingModalSwapState = { suspended: false };

  /** Backorders tab rows: plan backorders first, then backordered article orders; filtered by the search. */
  readonly combinedBackorders = computed<CombinedBackorderRow[]>(() => {
    const plans = this.servicePlans();
    const query = this.backordersSearch().trim().toLowerCase();
    const rows: CombinedBackorderRow[] = [
      ...this.backorders().map((backorder) => ({ kind: 'plan' as const, id: backorder.id, backorder })),
      ...this.articleBackorders().map((order) => ({ kind: 'article' as const, id: `order:${order.id}`, order })),
    ];

    if (!query) {
      return rows;
    }

    return rows.filter((row) => {
      const text =
        row.kind === 'plan'
          ? this.backorderDisplayTitle(row.backorder, plans)
          : [row.order.orderNumber, ...row.order.lines.map((line) => `${line.name} ${line.articleNumber}`)].join(' ');

      return text.toLowerCase().includes(query);
    });
  });
  /** Selected plan backorders (article order rows carry an `order:` id prefix). */
  readonly selectedPlanBackorderIds = computed(() =>
    this.selectedBackorders().filter((id) => !id.startsWith('order:')),
  );
  readonly backordersTotalCount = computed(
    () => this.summaryBackordersCount() + (this.articleOrdersSummary()?.backordered ?? 0),
  );

  readonly customerProfile$ = this.customerProfileFacade.getCustomerProfile$();
  readonly customerProfileUpdating$ = this.customerProfileFacade.getCustomerProfileUpdating$();
  readonly customerProfileError$ = this.customerProfileFacade.getCustomerProfileError$();
  readonly isCustomerProfileComplete$ = this.customerProfileFacade.isCustomerProfileComplete$();

  readonly termsUrl = this.environment.cookieConsent.urls.terms;
  readonly privacyUrl = this.environment.cookieConsent.urls.privacyPolicy;

  readonly countryOptions: BillingCountryOption[] = BILLING_COUNTRY_OPTIONS;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  constructor() {
    this.registerQueryParamModalOpeners();
    this.registerModalCloseWatchers();

    // Each tab loads its list when shown (hidden tabs do not query). The paging effects load the initial tab's page;
    // the Backorders tab has no paging effect and loads here.
    let firstPanel = true;

    effect(() => {
      const panel = this.mobilePanel();
      const initial = firstPanel;

      firstPanel = false;

      untracked(() => {
        if (panel === 'backorders') {
          this.reloadBackorders();
        } else if (!initial && panel === 'subscriptions') {
          this.paging.reload();
        } else if (!initial && panel === 'articles') {
          this.articleOrdersPaging.reload();
        }
      });
    });
  }

  private initialPlanIdFromQuery: string | null = null;
  autoBillingSetupFeedback: AutoBillingSetupFeedback | null = null;

  orderPlanId = '';
  orderAddons: PlanAddonOptionDto[] = [];
  /** Resolved addon selection (required addons included), in the order sent to the API. */
  orderAddonIds = new Set<string>();
  /** Locked addons and what requires each of them (plan, provisioning option or a selected parent addon). */
  orderAddonLocks = new Map<string, AddonRequirement[]>();
  /** Per-addon order field values, keyed by addon id then env key. */
  orderAddonConfigs: Record<string, Record<string, string>> = {};
  orderAddonsLoading = false;
  /** The customer's own addon picks (locked addons are never picks, so releasing a parent drops them). */
  private orderAddonPicks = new Set<string>();
  /** Optional children of the provisioning option to pre-select once the addon options are loaded. */
  private pendingOrderProvisioningChildren: ChildAddonLink[] | null = null;
  readonly orderInvalidAddonLabel = $localize`:@@featureSubscriptions-orderInvalidAddonLabel:Not available for the selected provider`;
  readonly orderPricingPreview = signal<PricingPreviewResponse | null>(null);
  /** Editing a plan line of the cart (null: a new line). The plan of the line cannot change. */
  readonly orderEditingCartItemId = signal<string | null>(null);
  /** Stored configuration of the edited line, applied as the wizard's options load. */
  private orderCartPrefill: {
    requestedConfig: Record<string, unknown>;
    addonIds: string[];
    /** Choices from a link (fields with fixed choices only); stored values of a cart line are masked. */
    addonConfigs?: Record<string, Record<string, string>>;
  } | null = null;
  /**
   * Secrets of the edited line kept as stored (`requestedConfig` paths, `addon:<id>.<key>` for add-on fields): their
   * fields start empty and send the placeholder back unless the customer enters a new value.
   */
  private orderKeptSecrets = new Set<string>();
  /** "Add to cart" / "Update cart item" is in flight. */
  readonly orderCartSubmitting = signal(false);
  readonly orderCartError = signal<string | null>(null);
  private orderAddedToCart = false;
  readonly unchangedSecretPlaceholder = $localize`:@@featureSubscriptions-secretUnchanged:Unchanged`;
  /** Goods of the selected plan (`requiresDeliveryAddress` plans only): presentation and stock status. */
  readonly orderPlanArticles = signal<ShopPlanArticles | null>(null);
  readonly orderPlanArticlesLoading = signal(false);
  private orderPlanArticlesSubscription: Subscription | null = null;
  /** The submitted plan waits for confirmation by an administrator (success message). */
  orderSubmittedNeedsConfirmation = false;
  /** Canonical schema key for geography when customer may choose (region or location). */
  orderGeographyFieldKey: 'region' | 'location' | null = null;
  orderLocationOptions: string[] = [];
  /** Regions of the plan, before those the provider account does not offer are left out. */
  private orderAllLocationOptions: string[] = [];
  private orderLocationsRequestId = 0;
  orderProvisioningLocation = '';
  orderLocationCatalog: ProviderLocationCatalog = new Map();
  orderProvisioningProvider = '';
  /** Customer cloud account the ordered service runs in (empty: platform infrastructure). */
  orderCloudAccountId = '';
  readonly orderCloudAccountChoices = signal<CustomerCloudAccountChoice[]>([]);
  readonly orderCloudAccountsLoading = signal(false);
  /** Service type the loaded account choices belong to (avoids reloading per provider change). */
  private orderCloudAccountsServiceTypeId: string | null = null;
  /** Account whose catalog (regions, server types, OS images) the form shows; empty: the platform's. */
  private orderCatalogAccountId = '';
  orderProvisioningServerType = '';
  orderServerTypeOptions: ServerType[] = [];
  orderServerTypesLoading = false;
  /** OS image catalog of the effective provider (empty for providers without OS image support). */
  orderOsImageCatalog: OsImage[] = [];
  orderOsImageCatalogLoading = false;
  readonly formatOsImageLabel = formatOsImageLabel;
  readonly orderOptionNoOsImageHint = $localize`:@@featureSubscriptions-optionNoOsImageHint:no compatible operating system with the selected add-ons`;
  /** The customer's OS image choice ('' = preselection). */
  orderOsImage = '';
  private orderOsImageRequestId = 0;
  private orderOsImageCatalogKey = '';
  orderCustomOrderFields: ScriptOrderField[] = [];
  orderCustomEnv: Record<string, string> = {};
  readonly orderFieldDefaultPlaceholder = 'Uses a pre-configured default if left empty';
  orderProvisioningOptions: OrderProvisioningOption[] = [];
  orderProvisioningOptionKey = '';
  orderProvisioningOptionsLoading = false;
  orderProvisioningOptionsError = false;
  orderCustomOrderFieldsLoading = false;
  orderCustomOrderFieldsError = false;
  private orderProvisioningRequestId = 0;
  private orderCustomFieldsRequestId = 0;
  private orderPricingRequestId = 0;
  private orderServerTypesRequestId = 0;
  orderPricingLoading = false;
  /** Signal for reactive conditional form fields; kept in sync with orderRequestedConfig.authenticationMethod. */
  authMethod = signal<IntegratedOrderAuthMethod>('users');
  readonly orderWizardStepIndex = signal(0);
  readonly orderOrderComplete = signal(false);
  /**
   * Plan order catalog (webshop-like, as the article catalog): cards with search and pages; the wizard (add-ons,
   * server, configuration, summary) starts once a plan is clicked. Editing a cart line skips it (the plan is fixed).
   */
  readonly orderPlanCatalogOpen = signal(true);
  private readonly contributedPlanFields = collectOrderPlanFields(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);
  readonly orderPlanFieldsContext = signal<OrderPlanFieldsContext | null>(null);
  readonly orderPlanFieldsState = signal<OrderPlanFieldsState | null>(null);
  /** Shipping quote of the chosen plan's goods (a row of the totals, as in the cart). */
  readonly orderShippingPreview = signal<ShippingPreview | null>(null);
  readonly orderPlanSearch = signal('');
  readonly orderPlanCatalogPage = signal(1);
  readonly orderPlanSearchPlaceholder = $localize`:@@featureSubscriptions-searchPlans:Search plans`;
  /** Chosen or linked type; without a plan of that type all plans are shown. */
  private readonly orderPlanTypeChoice = signal('');
  readonly orderPlanTypeAll = $localize`:@@featureSubscriptions-planTypeAll:All service types`;
  readonly orderPlanTypeLabel = $localize`:@@featureSubscriptions-planType:Service type`;
  private readonly orderablePlans = computed(() =>
    // Plans nobody can deploy right now (no provider credentials) are not offered.
    this.servicePlans().filter((plan) => plan.isOrderable !== false),
  );
  readonly orderPlanTypeOptions = computed(() =>
    orderPlanTypeOptions(this.orderablePlans(), this.serviceTypes() ?? []),
  );
  readonly orderPlanType = computed(() =>
    resolveOrderPlanType(this.orderPlanTypeChoice(), this.orderablePlans(), this.serviceTypes() ?? []),
  );
  /** Plans of the type that match the search (name, description, highlights, service type), in catalog order. */
  readonly orderPlanCatalogPlans = computed(() => {
    const terms = this.orderPlanSearch().trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const types = this.serviceTypes() ?? [];
    const plans = this.orderablePlans().filter((plan) => matchesOrderPlanType(plan, this.orderPlanType(), types));

    if (terms.length === 0) {
      return plans;
    }

    return plans.filter((plan) => {
      const text = [
        plan.name,
        plan.description ?? '',
        types.find(({ id }) => id === plan.serviceTypeId)?.name ?? '',
        ...(plan.orderingHighlights ?? []).map((line) => line.text),
      ]
        .join(' ')
        .toLocaleLowerCase();

      return terms.every((term) => text.includes(term));
    });
  });
  readonly orderPlanCatalogPageCount = computed(() =>
    Math.max(1, Math.ceil(this.orderPlanCatalogPlans().length / PLAN_CATALOG_PAGE_SIZE)),
  );
  readonly orderPlanCatalogPagePlans = computed(() => {
    const page = Math.min(this.orderPlanCatalogPage(), this.orderPlanCatalogPageCount());

    return this.orderPlanCatalogPlans().slice((page - 1) * PLAN_CATALOG_PAGE_SIZE, page * PLAN_CATALOG_PAGE_SIZE);
  });

  subscriptionToModify: SubscriptionResponse | null = null;
  configChangeServerType = '';
  configChangeServerTypeOptions: ServerType[] = [];
  configChangeServerTypesLoading = false;
  configChangeAddons: PlanAddonOptionDto[] = [];
  configChangeAddonsLoading = false;
  /** Target addon selection: active addons stay selected unless the customer removes them. */
  configChangeSelectedAddonIds = new Set<string>();
  /** Selected addons that stay required (plan, setup option or another selected addon): cannot be unticked. */
  configChangeAddonLocks = new Map<string, AddonRequirement[]>();
  /** Per-addon order field values for newly added addons, keyed by addon id then field key. */
  configChangeAddonConfigs: Record<string, Record<string, string>> = {};
  readonly configChangeWizardStepIndex = signal(0);
  readonly configChangeComplete = signal(false);
  private configChangeServerTypesRequestId = 0;
  private configChangeAddonsRequestId = 0;

  readonly configChangeSubmitting$ = this.configChangeFacade.getSubmitting$();
  readonly configChangeEligibility = toSignal(this.configChangeFacade.getEligibility$(), { initialValue: null });
  readonly configChangeEligibilityLoading = toSignal(this.configChangeFacade.getEligibilityLoading$(), {
    initialValue: false,
  });
  readonly configChangeEligibilityError = toSignal(this.configChangeFacade.getEligibilityError$(), {
    initialValue: null,
  });
  readonly configChangePreview = toSignal(this.configChangeFacade.getPreview$(), { initialValue: null });
  readonly configChangePreviewLoading = toSignal(this.configChangeFacade.getPreviewLoading$(), { initialValue: false });
  readonly configChangePreviewErrorCode = toSignal(this.configChangeFacade.getPreviewErrorCode$(), {
    initialValue: null,
  });
  readonly configChangePreviewFailed = toSignal(
    this.configChangeFacade.getPreviewError$().pipe(map((error) => error != null)),
    { initialValue: false },
  );
  readonly configChangeSubmitting = toSignal(this.configChangeFacade.getSubmitting$(), { initialValue: false });
  readonly configChangeSubmitErrorCode = toSignal(this.configChangeFacade.getSubmitErrorCode$(), {
    initialValue: null,
  });
  readonly configChangeSubmitFailed = toSignal(
    this.configChangeFacade.getSubmitError$().pipe(map((error) => error != null)),
    { initialValue: false },
  );

  /** Whether the selected integrated stack reads the product field (declared by the stack). */
  orderStackReads(field: string): boolean {
    return orderStackReadsField(this.orderRequestedConfig, field);
  }

  /** Whether the selected integrated stack supports the authentication method (declared by the stack). */
  orderStackSupportsAuthMethod(method: IntegratedOrderAuthMethod): boolean {
    return isOrderAuthMethodSupported(this.orderRequestedConfig, method);
  }

  onAuthMethodChange(value: IntegratedOrderAuthMethod): void {
    this.orderRequestedConfig = { ...this.orderRequestedConfig, authenticationMethod: value };
    this.authMethod.set(value);
    this.cdr.detectChanges();
  }

  onGitSetupModeChange(value: 'clone' | 'empty'): void {
    this.orderRequestedConfig = {
      ...this.orderRequestedConfig,
      git: { ...this.orderRequestedConfig.git, setupMode: value },
    };
    this.cdr.detectChanges();
  }

  isOrderGitCloneMode(): boolean {
    return (this.orderRequestedConfig.git?.setupMode ?? 'clone') === 'clone';
  }

  orderRequestedConfig: {
    /** Integrated stack key, `custom` or `none`. */
    service: string;
    /** Product fields and auth methods the selected integrated stack declares (order provisioning option). */
    productConfigFields: string[];
    authenticationMethods: IntegratedOrderAuthMethod[];
    authenticationMethod: IntegratedOrderAuthMethod;
    staticApiKey: string;
    disableSignup: boolean;
    smtp: { host: string; port: number; user: string; password: string; from: string };
    oidc: IntegratedOrderOidcConfig;
    saml: IntegratedOrderSamlConfig;
    hetznerApiToken: string;
    digitaloceanApiToken: string;
    git: {
      setupMode: 'clone' | 'empty';
      repositoryUrl: string;
      username: string;
      token: string;
      password: string;
      privateKey: string;
      commitAuthorName: string;
      commitAuthorEmail: string;
    };
  } = {
    service: LEGACY_DEFAULT_INTEGRATED_STACK_KEY,
    productConfigFields: [],
    authenticationMethods: [],
    authenticationMethod: 'users',
    staticApiKey: '',
    disableSignup: false,
    smtp: {
      host: 'mailhog',
      port: 1025,
      user: '',
      password: '',
      from: 'noreply@localhost',
    },
    oidc: createDefaultOidcOrderConfig(),
    saml: createDefaultSamlOrderConfig(),
    hetznerApiToken: '',
    digitaloceanApiToken: '',
    git: {
      setupMode: 'clone',
      repositoryUrl: '',
      username: '',
      token: '',
      password: '',
      privateKey: '',
      commitAuthorName: '',
      commitAuthorEmail: '',
    },
  };
  subscriptionToCancel: SubscriptionResponse | null = null;
  subscriptionToWithdraw: SubscriptionResponse | null = null;
  subscriptionToResume: SubscriptionResponse | null = null;
  backorderToRetry: BackorderResponse | null = null;
  backorderToCancel: BackorderResponse | null = null;

  profileForm: CustomerProfileDto = {};
  /** Custom notification routing of the profile form (recipient + carbon copies per group). */
  /** Warning on the billing currency card while the currency cannot change. */
  readonly currencyLockedLabel = billingCurrencyLockedLabel();
  profileRouting: NotificationRoutingForm = toNotificationRoutingForm(null);
  /** Letters can be chosen as preferred delivery (tenant has a postal provider). */
  profilePostalAvailable = false;
  /** Billing currency in the profile form (effective currency; changed via its own endpoint). */
  profileCurrency = DEFAULT_BILLING_CURRENCY;
  profileCurrencyInitial = DEFAULT_BILLING_CURRENCY;
  profileCurrencyChangeable = true;
  profileCurrencyBlockers: CustomerCurrencyBlocker[] = [];

  planNameByPlanId(plans: ServicePlanResponse[] | null, planId: string, apiPlanName?: string | null): string {
    const catalogName = plans?.find((p) => p.id === planId)?.name;

    return resolveNamedLabel(apiPlanName, catalogName);
  }

  subscriptionDisplayTitle(sub: SubscriptionResponse, plans: ServicePlanResponse[] | null): string {
    return this.planNameByPlanId(plans, sub.planId, sub.planName);
  }

  backorderDisplayTitle(bo: BackorderResponse, plans: ServicePlanResponse[] | null): string {
    return this.planNameByPlanId(plans, bo.planId, bo.planName);
  }

  subscriptionStatusLabel(status: string | null | undefined): string {
    return getSubscriptionStatusLabel(status);
  }

  subscriptionStatusBadgeTone(status: string | null | undefined): FpcBadgeTone {
    return getSubscriptionStatusBadgeTone(status);
  }

  provisioningStatusForSubscription(subscriptionId: string): string | undefined {
    return this.provisioningStatusBySubscriptionId()[subscriptionId];
  }

  showProvisioningStatusBadge(subscriptionId: string): boolean {
    const status = this.provisioningStatusForSubscription(subscriptionId);

    return status === 'pending' || status === 'failed';
  }

  provisioningStatusLabel(status: string | null | undefined): string {
    return getProvisioningStatusLabel(status);
  }

  provisioningStatusBadgeTone(status: string | null | undefined): FpcBadgeTone {
    return getProvisioningStatusBadgeTone(status);
  }

  backorderStatusLabel(status: string | null | undefined): string {
    return getBackorderStatusLabel(status);
  }

  backorderStatusBadgeTone(status: string | null | undefined): FpcBadgeTone {
    return getBackorderStatusBadgeTone(status);
  }

  profileCompleteLabel(isComplete: boolean): string {
    return getProfileCompleteLabel(isComplete);
  }

  vatIdValidationStatusLabel(status: string | null | undefined): string {
    return getVatIdValidationStatusLabel(status);
  }

  vatIdValidationStatusIconClass(status: string | null | undefined): string {
    return getVatIdValidationStatusIconClass(status);
  }

  /** Routed tabs: `/orders/subscriptions`, `/orders/articles`, `/orders/backorders`, `/orders/shipments`. */
  onMobilePanelTabChange(tabId: string | null): void {
    const tab = ORDERS_TABS.find((entry) => entry === tabId);

    if (!tab || tab === this.mobilePanel()) {
      return;
    }

    this.mobilePanel.set(tab);
    void this.router.navigate(['/orders', tab]);
  }

  mobilePanelLabel(panel: CustomerPlansMobilePanel): string {
    switch (panel) {
      case 'subscriptions':
        return $localize`:@@featureSubscriptions-mobilePanelSubscriptions:Subscriptions`;
      case 'articles':
        return $localize`:@@featureShop-tabArticleOrders:Goods`;
      case 'backorders':
        return $localize`:@@featureSubscriptions-mobilePanelBackorders:Backorders`;
      case 'shipments':
        return $localize`:@@featureShipments-tabShipments:Shipments`;
    }
  }

  /** Backorders tab: plan backorders and backordered article orders (both at the API maximum page size). */
  reloadBackorders(): void {
    if (untracked(this.mobilePanel) !== 'backorders') return;

    this.backordersFacade.loadBackorders({
      limit: 100,
      offset: 0,
      status: ['pending', 'retrying', 'fulfilling'],
    });
    this.loadArticleBackorders();
  }

  private loadArticleBackorders(): void {
    this.articleBackordersSubscription?.unsubscribe();
    this.articleBackordersLoading.set(true);
    this.articleBackordersSubscription = this.shopService
      .listArticleOrders({ status: 'backordered', limit: 100, offset: 0 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.articleBackorders.set(page.items ?? []);
          this.articleBackordersLoading.set(false);
        },
        error: () => {
          this.articleBackorders.set([]);
          this.articleBackordersLoading.set(false);
        },
      });
  }

  /** "2 x Widget", or the first name and how many more articles the order has. */
  articleOrderArticlesText(order: ArticleOrder): string {
    const lines = order.lines ?? [];

    if (lines.length === 0) {
      return '-';
    }

    if (lines.length === 1) {
      return `${formatInventoryQuantity(lines[0].quantity, lines[0].unit)} ${lines[0].name}`;
    }

    return $localize`:@@featureShop-articlesAndMore:${lines[0].name}:first: and ${lines.length - 1}:count: more`;
  }

  toggleArticleOrder(order: ArticleOrder): void {
    this.expandedArticleOrderId.update((id) => (id === order.id ? null : order.id));
  }

  /** Line columns per order (cached: the row detail re-renders on every check; prices use the order currency). */
  articleOrderLineColumns(order: ArticleOrder): FpcTableColumn<ArticleOrderLine>[] {
    let columns = this.articleOrderLineColumnsCache.get(order);

    if (!columns) {
      columns = [
        {
          id: 'fulfillment',
          label: $localize`:@@featureShop-colFulfillment:Fulfilment`,
          type: 'state',
          state: (line) => articleOrderLineState(line.fulfillmentStatus),
        },
        {
          id: 'name',
          label: $localize`:@@featureShop-colArticle:Article`,
          value: (line) => line.name,
          required: true,
          priority: 1,
        },
        {
          id: 'articleNumber',
          label: $localize`:@@featureShop-colArticleNumber:Article number`,
          value: (line) => line.articleNumber,
          mono: true,
          priority: 2,
        },
        {
          id: 'quantity',
          label: $localize`:@@featureShop-colQuantity:Quantity`,
          value: (line) => formatInventoryQuantity(line.quantity, line.unit),
          align: 'end',
          priority: 1,
        },
        {
          id: 'unitPrice',
          label: $localize`:@@featureShop-colUnitPriceNet:Unit price (net)`,
          value: (line) => formatBillingMoney(line.unitPriceNet, order.currency),
          align: 'end',
          priority: 2,
        },
        {
          id: 'lineTotal',
          label: $localize`:@@featureShop-colLineTotalNet:Line total (net)`,
          value: (line) => formatBillingMoney(line.lineNet, order.currency),
          align: 'end',
          priority: 1,
        },
      ];
      this.articleOrderLineColumnsCache.set(order, columns);
    }

    return columns;
  }

  private readonly articleOrderLineColumnsCache = new WeakMap<ArticleOrder, FpcTableColumn<ArticleOrderLine>[]>();

  onArticleOrderAction(order: ArticleOrder, action: string): void {
    if (action === 'cancel-order' && isArticleOrderCancellable(order.status, order.invoiceId))
      this.openCancelArticleOrderConfirm(order);
    else if (action === 'withdraw-article-order' && isArticleOrderWithdrawable(order))
      this.openWithdrawArticleOrderConfirm(order);
    else if (action === 'copy-id') fpcCopyText(order.id);
  }

  onCombinedBackorderAction(row: CombinedBackorderRow, action: string): void {
    if (row.kind === 'plan') this.onBackorderAction(row.backorder, action);
    else this.onArticleOrderAction(row.order, action);
  }

  openCancelArticleOrderConfirm(order: ArticleOrder): void {
    this.articleOrderToCancel = order;
    showBillingModal(this.cancelArticleOrderModalOpen);
  }

  confirmCancelArticleOrder(): void {
    if (!this.articleOrderToCancel) return;

    this.shopFacade.cancelOrder(this.articleOrderToCancel.id);
  }

  openWithdrawArticleOrderConfirm(order: ArticleOrder): void {
    this.articleOrderToWithdraw = order;
    showBillingModal(this.withdrawArticleOrderModalOpen);
  }

  confirmWithdrawArticleOrder(): void {
    if (!this.articleOrderToWithdraw) return;

    this.shopFacade.withdrawOrder(this.articleOrderToWithdraw.id);
  }

  canOrderArticles(): boolean {
    return this.isCustomerProfileComplete() && this.deliveryAddressesComplete();
  }

  openArticleOrderModal(): void {
    this.orderTypeReturn = null;

    if (!this.canOrderArticles()) return;

    showBillingModal(this.articleOrderModalOpen);
  }

  /** The choice of the order type modal: its close transition ends first, so no two backdrops stack. */
  onOrderTypeChosen(kind: OrderTypeChoice): void {
    setTimeout(() => {
      if (kind === 'services') {
        this.openOrderPlanModal();
      } else if (kind === 'goods') {
        this.openArticleOrderModal();
      } else {
        this.openDeliveryAddressesModal();
      }

      this.orderTypeReturn = kind;
    }, BILLING_MODAL_TRANSITION_MS);
  }

  /** A modal opened from the order type chooser was closed by hand: swap back to the chooser. */
  onOrderModalDismissed(kind: OrderTypeChoice): void {
    if (this.orderTypeReturn !== kind) {
      return;
    }

    this.orderTypeReturn = null;
    setTimeout(() => showBillingModal(this.orderTypeModalOpen), BILLING_MODAL_TRANSITION_MS);
  }

  /** Confirmation text of the cancel dialog: plans awaiting confirmation and one-time plans end at once. */
  cancelSubscriptionMessage(): string {
    const sub = this.subscriptionToCancel;

    if (sub?.status === 'pending_confirmation') {
      return $localize`:@@featureSubscriptions-cancelPendingConfirmation:This order has not been confirmed yet. Cancelling withdraws it immediately.`;
    }

    if (sub && this.isOncePlan(this.getSelectedPlan(this.servicePlans(), sub.planId))) {
      return $localize`:@@featureSubscriptions-cancelOncePlan:This one-time plan ends immediately when cancelled. The one-time charge is not refunded.`;
    }

    return $localize`:@@featureSubscriptions-cancelSubscriptionConfirm:Are you sure you want to cancel this subscription? It will remain active until the end of the current period.`;
  }

  /** Shipping of a goods order as billed on its invoice (net; VAT like the goods). */
  shippingText(order: ArticleOrder): string {
    return formatBillingMoney(order.shippingNet ?? 0, order.currency);
  }

  formatDate(value: string | null | undefined): string {
    if (!value) return '-';

    return formatBillingDate(value, '-');
  }

  formatSubscriptionPeriod(sub: SubscriptionResponse): string {
    if (!sub.currentPeriodStart || !sub.currentPeriodEnd) return '-';

    return formatBillingDateRange(sub.currentPeriodStart, sub.currentPeriodEnd);
  }

  toggleSubscription(sub: SubscriptionResponse): void {
    this.expandedSubscriptionId.update((id) => (id === sub.id ? null : sub.id));
  }

  onSubscriptionAction(sub: SubscriptionResponse, action: string): void {
    if ((action === 'modify' || action === 'resume') && this.isSubscriptionSuspended(sub)) return;

    if (action === 'modify') this.openModifyConfigModal(sub);
    else if (action === 'resume') this.openResumeConfirm(sub);
    else if (action === 'withdraw') this.openWithdrawConfirm(sub);
    else if (action === 'cancel') this.openCancelConfirm(sub);
    else if (action === 'references') this.openReferencesModal(sub);
    else if (action === 'copy-id') fpcCopyText(sub.id);
  }

  onBackorderAction(bo: BackorderResponse, action: string): void {
    if (action === 'retry') this.retryBackorder(bo);
    else if (action === 'withdraw-order') this.openCancelBackorderConfirm(bo);
    else if (action === 'copy-id') fpcCopyText(bo.id);
  }

  /** Bulk Resume: one `POST /subscriptions/:id/resume` per subscription pending cancellation. */
  async resumeSelected(): Promise<void> {
    const targets = this.resumableSelection();

    if (targets.length === 0) return;

    const result = await fpcRunBulk(targets, (sub) =>
      firstValueFrom(this.subscriptionsService.resumeSubscription(sub.id)),
    );

    this.notify.result(dbBulkSummary(result, (sub) => this.subscriptionDisplayTitle(sub, this.servicePlans())));
    this.selectedSubscriptions.set([]);
    this.paging.reload();
  }

  /** Bulk Retry: one `POST /backorders/:id/retry` per selected backorder. */
  async retrySelectedBackorders(): Promise<void> {
    const ids = new Set(this.selectedPlanBackorderIds());
    const targets = this.backorders().filter((bo) => ids.has(bo.id));

    if (targets.length === 0) return;

    const result = await fpcRunBulk(targets, (bo) => firstValueFrom(this.backordersService.retryBackorder(bo.id)));

    this.notify.result(dbBulkSummary(result, (bo) => this.backorderDisplayTitle(bo, this.servicePlans())));
    this.selectedBackorders.set([]);
    this.reloadBackorders();
  }

  /** Columns per subscription (cached: the row detail re-renders on every check). */
  serviceColumns(sub: SubscriptionResponse): FpcTableColumn<SubscriptionItemResponse>[] {
    let columns = this.serviceColumnsCache.get(sub);

    if (!columns) {
      columns = [
        {
          id: 'state',
          label: $localize`:@@featureAdminSubscriptions-colProvisioning:Provisioning`,
          type: 'state',
          state: (item) => provisioningState(resolveSubscriptionItemProvisioningDisplayStatus(item, sub.status)),
        },
        {
          id: 'service',
          label: $localize`:@@featureAdminSubscriptions-colService:Service`,
          value: (item) => this.serviceDisplayLabel(item),
          required: true,
          priority: 1,
        },
      ];
      this.serviceColumnsCache.set(sub, columns);
    }

    return columns;
  }

  serviceRowMenu(sub: SubscriptionResponse): (item: SubscriptionItemResponse) => FpcMenuItem[] {
    let menu = this.serviceRowMenuCache.get(sub);

    if (!menu) {
      menu = (item) =>
        canRenameService(item, sub.status)
          ? [renameServiceMenuItem(item.suspended ? suspendedServiceMessage(item.suspensionCause) : null)]
          : [];
      this.serviceRowMenuCache.set(sub, menu);
    }

    return menu;
  }

  onServiceAction(sub: SubscriptionResponse, item: SubscriptionItemResponse, action: string): void {
    if (action === 'rename' && !item.suspended) {
      this.serviceRename()?.open({ ...item, subscriptionId: sub.id, itemId: item.id });
    }
  }

  serviceLinkFor(sub: SubscriptionResponse): (item: SubscriptionItemResponse) => string | null {
    let link = this.serviceLinkCache.get(sub);

    if (!link) {
      link = (item) =>
        this.isServiceDetailEligible(sub, item)
          ? `${this.serviceDetailLink(sub, item).join('/')}?from=subscriptions`
          : null;
      this.serviceLinkCache.set(sub, link);
    }

    return link;
  }

  private readonly serviceColumnsCache = new WeakMap<
    SubscriptionResponse,
    FpcTableColumn<SubscriptionItemResponse>[]
  >();
  private readonly serviceRename = viewChild(ServiceRenameComponent);
  private readonly serviceRowMenuCache = new WeakMap<
    SubscriptionResponse,
    (item: SubscriptionItemResponse) => FpcMenuItem[]
  >();
  private readonly serviceLinkCache = new WeakMap<
    SubscriptionResponse,
    (item: SubscriptionItemResponse) => string | null
  >();

  /**
   * Final plan price: the server-computed `customerPrice` (plan, or plan on a server type). Base price and margins
   * are internal and only reach admins; the local formula (same as backend PricingService) is the fallback for
   * responses without a server price.
   */
  getPlanTotalPrice(plan: ServicePlanResponse, serverType?: ServerType | null): number | null {
    return resolvePlanCustomerPrice(plan, serverType);
  }

  formatOrderPlanPrice(plan: ServicePlanResponse, serverTypeId?: string): string {
    const serverType =
      serverTypeId?.trim() && this.orderServerTypeOptions.length > 0
        ? (this.orderServerTypeOptions.find((st) => st.id === serverTypeId) ?? null)
        : null;

    if (serverType?.priceUnavailable || (!serverType && plan.priceUnavailable)) return priceUnavailableLabel();

    const total = this.getPlanTotalPrice(plan, serverType);

    if (total === null) return '-';

    return this.formatCurrencyAmount(total, serverType?.currency ?? plan.currency);
  }

  formatServerTypeOptionLabel(st: ServerType): string {
    // Own prices for the customer's cloud account are the same for every server type.
    if (this.orderCloudAccountId && st.customerPrice == null && !st.priceUnavailable) {
      return formatServerTypeOption(st, { includePrice: false });
    }

    return this.formatCustomerServerTypeOptionLabel(st, this.getCurrentOrderPlan());
  }

  /** Formats plan price for display (e.g. "€4.51" or "-"). */
  formatPlanPrice(plan: ServicePlanResponse): string {
    return this.formatPlanOptionPrice(plan);
  }

  /**
   * Customer-facing server type label: specs plus plan price including margins
   * (same total formula as plan options / pricing preview).
   */
  private formatCustomerServerTypeOptionLabel(st: ServerType, plan: ServicePlanResponse | null): string {
    const baseLabel = formatServerTypeOption(st, { includePrice: false });

    if (!plan) {
      return baseLabel;
    }

    if (st.priceUnavailable) {
      return `${baseLabel} - ${priceUnavailableLabel()}`;
    }

    const total = this.getPlanTotalPrice(plan, st);

    if (total === null) {
      return baseLabel;
    }

    const interval = getBillingIntervalLabel(plan.billingIntervalValue, plan.billingIntervalType);

    return `${baseLabel} - ${this.formatCurrencyAmount(total, st.currency ?? plan.currency)} / ${interval}`;
  }

  /** Money in the currency of its response (customer prices: the billing currency; EUR when missing). */
  formatCurrencyAmount(amount: number | null | undefined, currency?: string | null): string {
    return formatBillingMoney(amount, currency);
  }

  /** Currency of the order being configured: the preview's, else the selected plan's (customer currency). */
  orderCurrency(): string | undefined {
    return this.orderPricingPreview()?.currency ?? this.getCurrentOrderPlan()?.currency;
  }

  /** Addon period price on order forms (unavailable in the customer currency: a hint instead). */
  formatOrderAddonPrice(addon: { periodPrice: number | null; currency?: string; priceUnavailable?: boolean }): string {
    return formatCustomerPrice(addon.periodPrice, addon.currency, { unavailable: addon.priceUnavailable });
  }

  readonly priceUnavailableHint = priceUnavailableHint();

  /** The order has no price in the customer's currency (plan, server type or a selected addon): cannot be placed. */
  isOrderPriceUnavailable(): boolean {
    return (
      this.orderPricingPreview()?.priceUnavailable === true || this.getCurrentOrderPlan()?.priceUnavailable === true
    );
  }

  /** Everything that makes the first invoice differ from the regular price (gross). */
  orderStartPriceRows(): StartPriceRow[] {
    return orderStartPriceRows(this.orderPricingPreview());
  }

  formatOrderAmount(amount: number): string {
    return formatPricingCurrencyAmount(amount, this.orderCurrency());
  }

  /** Setup fee and first price of a plan in the catalog. */
  planStartPrices(plan: ServicePlanResponse): string | null {
    return planStartPriceNote(plan, plan.customerSetupFee, plan.customerFirstPrice);
  }

  orderPricingLeadingRows(): PricingTotalsLeadingRow[] {
    const pricing = this.orderPricingPreview();

    if (!pricing) {
      return [];
    }

    const rows: PricingTotalsLeadingRow[] = [
      {
        label: $localize`:@@featureSubscriptions-productBase:Product total (net)`,
        amount: pricing.totalPrice,
        strong: true,
        borderBottom: true,
      },
    ];

    for (const addonLine of pricing.addonLines ?? []) {
      rows.push({
        label: addonLine.name,
        amount: addonLine.periodPrice,
        unavailable: addonLine.unavailable === true,
        invalid: addonLine.invalid === true,
        invalidLabel: addonLine.invalid === true ? this.orderInvalidAddonLabel : undefined,
      });
    }

    if ((pricing.addonLines?.length ?? 0) > 0) {
      rows.push({
        label: $localize`:@@featureSubscriptions-addonsTotal:Add-ons total`,
        amount: pricing.addonsTotal ?? 0,
        strong: true,
        borderBottom: true,
      });
    }

    const shipping = this.orderShippingCharge();

    if (shipping !== null) {
      rows.push({
        label: $localize`:@@featureCart-shipping:Shipping (net)`,
        amount: shipping,
        ...(shipping > 0 ? {} : { text: $localize`:@@featureCart-shippingFree:Free` }),
        borderBottom: true,
      });
    }

    return rows;
  }

  /**
   * Shipping of the chosen plan's goods (charged once, with the plan's tax like its goods): the net amount, 0 when
   * free, null without a charge to show (plan without goods, shipping not configured, no address, not shippable).
   */
  orderShippingCharge(): number | null {
    const preview = this.orderShippingPreview();

    if (!preview || !this.orderPlanRequiresDelivery(this.getCurrentOrderPlan())) {
      return null;
    }

    if (preview.status === 'free') {
      return 0;
    }

    return preview.status === 'charged' && Number.isFinite(Number(preview.net)) ? Number(preview.net) : null;
  }

  orderPricingTotalsSummary(): PricingTotalsSummary | null {
    const pricing = this.orderPricingPreview();

    if (!pricing) {
      return null;
    }

    const shipping = this.orderShippingCharge() ?? 0;

    if (shipping <= 0) {
      return buildPricingTotalsSummary({
        net: Number(pricing.grandTotal ?? pricing.totalPrice),
        tax: Number(pricing.taxTotal),
        taxRate: Number(pricing.taxRate),
        gross: Number(pricing.totalGross),
      });
    }

    // Shipping follows the goods' tax: the plan's rate (as on the invoice that charges it).
    const taxRate = Number(pricing.taxRate);
    const net = Number(pricing.grandTotal ?? pricing.totalPrice) + shipping;
    const tax = Number(pricing.taxTotal) + Math.round(shipping * taxRate) / 100;

    return buildPricingTotalsSummary({ net, tax, taxRate, gross: net + tax });
  }

  formatEntryPeriodPrice(
    totalPrice: number | null | undefined,
    plan: ServicePlanResponse | null,
    currency?: string | null,
  ): string {
    if (totalPrice == null || !Number.isFinite(totalPrice)) {
      return '-';
    }

    const price = this.formatCurrencyAmount(totalPrice, currency);

    if (!plan) {
      return price;
    }

    return `${price} / ${getBillingIntervalLabel(plan.billingIntervalValue, plan.billingIntervalType)}`;
  }

  formatSubscriptionPeriodPrice(sub: SubscriptionResponse, plans: ServicePlanResponse[] | null): string {
    const plan = this.getSelectedPlan(plans, sub.planId);

    return formatSubscriptionPriceCell(
      sub.periodTotalPrice,
      plan ? { value: plan.billingIntervalValue, type: plan.billingIntervalType } : null,
      (sub.meters?.length ?? 0) > 0,
      (amount) => this.formatCurrencyAmount(amount, sub.currency),
      sub,
    );
  }

  /** Usage meters of a subscription with its currency (cached: the row detail re-renders on every check). */
  subscriptionMeters(sub: SubscriptionResponse): SubscriptionMeterRow[] {
    let rows = this.meterRowsCache.get(sub);

    if (!rows) {
      rows = (sub.meters ?? []).map((meter) => ({ ...meter, currency: meter.currency ?? sub.currency }));
      this.meterRowsCache.set(sub, rows);
    }

    return rows;
  }

  private readonly meterRowsCache = new WeakMap<SubscriptionResponse, SubscriptionMeterRow[]>();

  subscriptionItems(sub: SubscriptionResponse): SubscriptionItemResponse[] {
    return sub.items ?? [];
  }

  serviceDisplayLabel(item: SubscriptionItemResponse): string {
    return resolveServiceDisplayLabel(item);
  }

  isServiceDetailEligible(sub: SubscriptionResponse, item: SubscriptionItemResponse): boolean {
    return isSubscriptionItemDetailEligible(item, sub.status);
  }

  itemProvisioningStatusLabel(sub: SubscriptionResponse, item: SubscriptionItemResponse): string {
    return getProvisioningStatusLabel(resolveSubscriptionItemProvisioningDisplayStatus(item, sub.status));
  }

  itemProvisioningStatusBadgeTone(sub: SubscriptionResponse, item: SubscriptionItemResponse): FpcBadgeTone {
    return getProvisioningStatusBadgeTone(resolveSubscriptionItemProvisioningDisplayStatus(item, sub.status));
  }

  serviceDetailLink(sub: SubscriptionResponse, item: SubscriptionItemResponse): string[] {
    return ['/subscriptions', sub.id, 'services', item.id];
  }

  hasSubscriptionMeters(sub: SubscriptionResponse): boolean {
    return this.subscriptionMeters(sub).length > 0;
  }

  /** Meter charges of a subscription, in the subscription currency (EUR when missing). */
  formatMeterCharge(amount: number, currency?: string | null): string {
    return formatBillingMoney(amount, currency);
  }

  formatMeterValue(meter: SubscriptionMeterSummary): string {
    const unit = meter.unitLabel ? ` ${meter.unitLabel}` : '';

    return `${meter.aggregatedValue}${unit}`;
  }

  formatMeterBillingDetails(meter: SubscriptionMeterSummary): string {
    const unit = meter.unitLabel ? ` ${meter.unitLabel}` : '';
    const parts: string[] = [];

    if (meter.effectiveIncludedUsage > 0) {
      parts.push(
        $localize`:@@featureSubscriptions-meterIncludedAllowance:${meter.effectiveIncludedUsage}${unit}:value: included`,
      );
    }

    if (meter.billableValue !== meter.aggregatedValue) {
      parts.push($localize`:@@featureSubscriptions-meterBillableValue:${meter.billableValue}${unit}:value: billable`);
    }

    return parts.join(', ');
  }

  hasMeterBillingDetails(meter: SubscriptionMeterSummary): boolean {
    return meter.effectiveIncludedUsage > 0 || meter.billableValue !== meter.aggregatedValue;
  }

  meterAggregatorLabel(aggregator: string | null | undefined): string {
    return getMeterAggregatorLabel(aggregator);
  }

  formatOrderMeterPrice(meter: {
    effectiveUnitPriceNet: number | null;
    unitLabel?: string | null;
    currency?: string | null;
    priceUnavailable?: boolean;
  }): string {
    return formatCustomerMeterPrice(meter);
  }

  formatBackorderPeriodPrice(bo: BackorderResponse, plans: ServicePlanResponse[] | null): string {
    return this.formatEntryPeriodPrice(bo.periodTotalPrice, this.getSelectedPlan(plans, bo.planId), bo.currency);
  }

  /** Summary row: "One time" for one-time plans, else the interval ("Monthly", "Every 3 months"). */
  billingIntervalLabel(plan: ServicePlanResponse): string {
    return getBillingIntervalLabel(plan.billingIntervalValue, plan.billingIntervalType);
  }

  durationLabel(value: number, type: string): string {
    return getBillingIntervalDurationLabel(value, type);
  }

  /** Price of a plan in the catalog and on the chosen plan: price + billing interval. */
  formatPlanPriceLabel(plan: ServicePlanResponse): string {
    if (isDomainPlan(plan) && plan.autoRecalculatePriceDaily === true) {
      return $localize`:@@featureSubscriptions-domainPlanPrice:Price by domain ending`;
    }

    const price = this.formatPlanOptionPrice(plan);
    const interval = getBillingIntervalLabel(plan.billingIntervalValue, plan.billingIntervalType);

    return `${price} / ${interval}`;
  }

  // ---- Plan order catalog ----

  showOrderPlanCatalog(): boolean {
    return this.orderPlanCatalogOpen() && this.orderEditingCartItemId() === null && !this.orderOrderComplete();
  }

  onOrderPlanSearch(value: string): void {
    this.orderPlanSearch.set(value);
    this.orderPlanCatalogPage.set(1);
  }

  onOrderPlanTypeChange(type: string): void {
    this.orderPlanTypeChoice.set(type);
    this.orderPlanCatalogPage.set(1);
  }

  goToOrderPlanCatalogPage(page: number): void {
    this.orderPlanCatalogPage.set(Math.min(Math.max(1, page), this.orderPlanCatalogPageCount()));
    this.scrollOrderPlanModalToTop();
  }

  /** A plan can be chosen when it has a price in the customer's currency. */
  isOrderPlanSelectable(plan: ServicePlanResponse): boolean {
    return plan.priceUnavailable !== true;
  }

  /** Opens the wizard for the clicked plan (a different plan starts over; the same plan keeps its choices). */
  selectOrderPlanFromCatalog(plan: ServicePlanResponse): void {
    if (!this.isOrderPlanSelectable(plan)) {
      return;
    }

    if (plan.id !== this.orderPlanId.trim()) {
      this.orderPlanId = plan.id;
      this.onOrderPlanIdChange();
    }

    this.orderWizardStepIndex.set(0);
    this.orderPlanCatalogOpen.set(false);
    this.scrollOrderPlanModalToTop();
  }

  private resetOrderPlanCatalog(): void {
    this.orderPlanCatalogOpen.set(true);
    this.orderPlanSearch.set('');
    this.orderPlanTypeChoice.set('');
    this.orderPlanCatalogPage.set(1);
  }

  /**
   * Each plan option uses that plan's own base price.
   * Server-type override applies only to the currently selected plan when it offers Server & region.
   */
  private formatPlanOptionPrice(plan: ServicePlanResponse): string {
    const isSelected = plan.id === this.orderPlanId.trim();
    const useSelectedServerType =
      isSelected &&
      plan.allowCustomerServerTypeSelection === true &&
      this.orderProvisioningServerType.trim().length > 0 &&
      this.orderServerTypeOptions.length > 0;

    return this.formatOrderPlanPrice(plan, useSelectedServerType ? this.orderProvisioningServerType : undefined);
  }

  /** Returns the plan matching planId from the list, or null. */
  getSelectedPlan(plans: ServicePlanResponse[] | null, planId: string): ServicePlanResponse | null {
    if (!plans?.length || !planId?.trim()) return null;

    return plans.find((p) => p.id === planId) ?? null;
  }

  ngOnInit(): void {
    this.subscriptionsFacade.loadSubscriptionsSummary();
    this.servicePlansFacade.loadServicePlans();
    this.serviceTypesFacade.loadServiceTypes();
    this.serviceTypesFacade.loadProviderDetails();
    this.customerProfileFacade.loadCustomerProfile();
    this.shopFacade.loadDeliveryAddresses();
    this.shopFacade.loadOrdersSummary();
    this.shipmentsFacade.loadSummary();

    this.subscriptionsFacade
      .getSubscriptionsSummary$()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((summary) => {
        if (!summary) {
          return;
        }

        this.summarySubscriptionsTotal.set(summary.total);
        this.summaryActiveCount.set(summary.active);
        this.summaryBackordersCount.set(summary.pendingBackorders);
      });

    this.subscriptionsLoading$
      .pipe(
        filter((loading) => !loading),
        take(1),
      )
      .subscribe(() => this.serverInfoFacade.loadOverviewServerInfo());

    // Re-sync the order wizard when the plans and service types were (re)loaded after it opened. Only once both are there:
    // without the plan, the provider, region and server type (also preselected ones) would be cleared.
    combineLatest([this.servicePlansLoading$, this.serviceTypesFacade.getServiceTypesLoading$()])
      .pipe(
        map(([plansLoading, typesLoading]) => plansLoading || typesLoading),
        pairwise(),
        filter(([wasLoading, isLoading]) => wasLoading && !isLoading),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (!this.orderPlanId.trim()) {
          return;
        }

        this.syncOrderProviderState();
        this.syncOrderProvisioningLocationState();
        this.syncOrderServerTypeState();
        this.syncOrderPricingPreview();
      });
  }

  /**
   * Open order/profile modals from `?order=true` (plan wizard; with `plan`, optionally `provider`, `region`,
   * `serverType` and `addons` preselect a configuration, e.g. from a price calculator; `serviceType` filters the catalog) / `?order=choose` (services or goods) / `?profile=true`
   * (and plan / autoBilling).
   * Subscribes in the constructor so the first URL (deep link or dashboard CTA) is not missed.
   * Reads from the router URL so nested empty-path routes cannot hide query params. Clears the
   * flags after handling so the same CTA can open again.
   */
  private registerQueryParamModalOpeners(): void {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        map(() => this.router.parseUrl(this.router.url).queryParams),
        startWith(this.router.parseUrl(this.router.url).queryParams),
        map((params) => ({
          plan: typeof params['plan'] === 'string' ? params['plan'].trim() || null : null,
          order: params['order'] === 'true',
          serviceType: typeof params['serviceType'] === 'string' ? params['serviceType'].trim() : '',
          selection: orderSelectionFromQueryParams(params),
          orderChoice: params['order'] === 'choose',
          profile: params['profile'] === 'true',
          deliveryAddresses: params['deliveryAddresses'] === 'true',
          autoBilling: typeof params['autoBilling'] === 'string' ? params['autoBilling'] : null,
          editCartItem: typeof params['editCartItem'] === 'string' ? params['editCartItem'].trim() || null : null,
        })),
        distinctUntilChanged(
          (previous, next) =>
            previous.plan === next.plan &&
            previous.order === next.order &&
            previous.serviceType === next.serviceType &&
            JSON.stringify(previous.selection) === JSON.stringify(next.selection) &&
            previous.orderChoice === next.orderChoice &&
            previous.profile === next.profile &&
            previous.deliveryAddresses === next.deliveryAddresses &&
            previous.autoBilling === next.autoBilling &&
            previous.editCartItem === next.editCartItem,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(
        ({
          plan,
          order,
          serviceType,
          selection,
          orderChoice,
          profile,
          deliveryAddresses,
          autoBilling,
          editCartItem,
        }) => {
          if (plan) {
            this.initialPlanIdFromQuery = plan;
          }

          if (autoBilling === 'setup_success') {
            this.autoBillingSetupFeedback = 'waiting';
            this.startAutoBillingConfirmationPoll();
          } else if (autoBilling === 'setup_cancel') {
            this.autoBillingSetupFeedback = 'canceled';
          }

          const clearParams: Record<string, null> = {};

          if (autoBilling) {
            clearParams['autoBilling'] = null;
          }

          if (order) {
            if (serviceType && !plan) {
              this.initialPlanIdFromQuery = null;
            }

            this.openOrderPlanModal(null, null, plan ? selection : null);
            clearParams['order'] = null;

            if (serviceType) {
              this.onOrderPlanTypeChange(serviceType);
              clearParams['serviceType'] = null;
            }

            for (const key of ORDER_SELECTION_QUERY_PARAMS) {
              clearParams[key] = null;
            }
          }

          if (orderChoice) {
            showBillingModal(this.orderTypeModalOpen);
            clearParams['order'] = null;
          }

          if (profile) {
            this.openEditProfileModal();
            clearParams['profile'] = null;
          }

          if (deliveryAddresses) {
            this.openDeliveryAddressesModal();
            clearParams['deliveryAddresses'] = null;
          }

          if (editCartItem) {
            this.openCartItemForEdit(editCartItem);
            clearParams['editCartItem'] = null;
          }

          if (Object.keys(clearParams).length > 0) {
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: clearParams,
              queryParamsHandling: 'merge',
              replaceUrl: true,
            });
          }
        },
      );
  }

  /**
   * Opens the plan order wizard; with a plan line of the cart it edits that line (plan fixed, configuration prefilled,
   * the final button updates the line).
   */
  openOrderPlanModal(
    preferredPlanId?: string | null,
    cartItem?: CartItem | null,
    selection?: OrderSelectionFromUrl | null,
  ): void {
    this.orderTypeReturn = null;
    this.resetOrderFormState();
    this.resetOrderRequestedConfig();

    if (selection) {
      this.orderCartPrefill = selection;
    }

    if (cartItem?.plan) {
      const plan = cartItem.plan;

      this.orderEditingCartItemId.set(cartItem.id);
      this.orderCartPrefill = {
        requestedConfig: stripSecretPlaceholders(plan.requestedConfig ?? {}),
        addonIds: plan.addonIds ?? [],
      };

      // Until the provisioning options load, the line keeps the stack and product fields it was stored with.
      const storedService = plan.requestedConfig?.['service'];

      if (typeof storedService === 'string' && canonicalizeIntegratedProvisioningService(storedService)) {
        this.orderRequestedConfig = {
          ...integratedOrderFormFromRequestedConfig(this.orderRequestedConfig, this.orderCartPrefill.requestedConfig),
          service: storedService,
          productConfigFields: productConfigFieldsOfRequestedConfig(plan.requestedConfig ?? {}),
        };
      }

      this.orderKeptSecrets = new Set([
        ...collectSecretPlaceholderPaths(plan.requestedConfig ?? {}),
        ...Object.entries(plan.addonConfigs ?? {}).flatMap(([addonId, values]) =>
          Object.entries(values)
            .filter(([, value]) => value === CART_SECRET_PLACEHOLDER)
            .map(([key]) => `addon:${addonId}.${key}`),
        ),
      ]);
    }

    const effectivePreferredPlanId = (cartItem?.plan?.planId ?? preferredPlanId ?? this.initialPlanIdFromQuery)?.trim();

    this.resetOrderPlanCatalog();
    this.orderShippingPreview.set(null);

    // Wait for the complete plan list: the plans load in batches, and a partial batch may not hold the preferred plan
    // (an edited cart line would then lose its plan and fall back to the catalog). The service types name the providers a
    // plan allows: without them, a preselected provider, region and server type would be dropped.
    combineLatest([this.servicePlans$, this.servicePlansLoading$, this.serviceTypesFacade.getServiceTypesLoading$()])
      .pipe(
        filter(([plans, loading, typesLoading]) => !loading && !typesLoading && (plans?.length ?? 0) > 0),
        map(([plans]) => plans),
        take(1),
      )
      .subscribe((plans) => {
        if (effectivePreferredPlanId) {
          const matchingPlan = plans.find((plan) => plan.id === effectivePreferredPlanId);

          if (matchingPlan) {
            this.orderPlanId = matchingPlan.id;
            this.orderPlanCatalogOpen.set(false);
            this.startOrderPlanFields(cartItem?.plan?.requestedConfig ?? null);
            this.orderProvisioningProvider = this.cartPrefillString('provider') ?? '';
            this.syncOrderProviderState();
            this.syncOrderProvisioningLocationState();
            this.syncOrderServerTypeState();
            this.syncOrderProvisioningOptions();
            this.syncOrderAddons();
            this.syncOrderPlanArticles();
            this.syncOrderPricingPreview();

            return;
          }
        }

        // No (or no longer offered) plan: the catalog opens; an edited line becomes a new line.
        this.orderEditingCartItemId.set(null);
        this.orderCartPrefill = null;
        this.orderKeptSecrets = new Set();
      });
    showBillingModal(this.orderPlanModalOpen);
  }

  /** Edits a plan line of the cart (`?editCartItem=<id>` from the cart sidebar). */
  private openCartItemForEdit(itemId: string): void {
    this.cartFacade.load();
    combineLatest([this.cartFacade.cart$, this.cartFacade.loading$])
      .pipe(
        filter(([cart, loading]) => !loading && cart !== null),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([cart]) => {
        const item = cart?.items.find((entry) => entry.id === itemId);

        if (item?.plan) {
          this.openOrderPlanModal(item.plan.planId, item);
        }
      });
  }

  /** A text value of the edited line's stored configuration (provider, region, server type, ...). */
  private cartPrefillString(key: string): string | null {
    const value = this.orderCartPrefill?.requestedConfig[key];

    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private cartPrefillEnv(key: string): string {
    const env = this.orderCartPrefill?.requestedConfig['env'];
    const value = env && typeof env === 'object' ? (env as Record<string, unknown>)[key] : undefined;

    return typeof value === 'string' ? value : '';
  }

  /** The provisioning option of the edited line: its stored key, else the one of its stored service. */
  private cartPrefillProvisioningOption(options: OrderProvisioningOption[]): OrderProvisioningOption | null {
    if (!this.orderCartPrefill) {
      return null;
    }

    const key = this.cartPrefillString('provisioningOptionKey');
    const service = this.cartPrefillString('service');

    return (
      (key ? options.find((option) => option.optionKey === key) : undefined) ??
      options.find((option) =>
        service === 'none'
          ? option.type === 'none'
          : service === 'custom'
            ? option.type === 'custom'
            : option.type === 'integrated' && option.service === service,
      ) ??
      null
    );
  }

  /** Integrated stacks: authentication, mail, git and provider tokens of the edited line. */
  private applyCartPrefillIntegratedConfig(option: OrderProvisioningOption): void {
    if (!this.orderCartPrefill || option.type !== 'integrated') {
      return;
    }

    this.orderRequestedConfig = integratedOrderFormFromRequestedConfig(
      this.orderRequestedConfig,
      this.orderCartPrefill.requestedConfig,
    );
    this.authMethod.set(this.orderRequestedConfig.authenticationMethod);
  }

  /** Add-ons of the edited line (their field values are masked: they start empty and keep the stored values). */
  private applyCartPrefillAddons(): void {
    if (!this.orderCartPrefill) {
      return;
    }

    const available = this.orderCartPrefill.addonIds.filter((id) => this.orderAddons.some((addon) => addon.id === id));

    this.orderAddonIds = new Set(available);
    this.orderAddonPicks = new Set(available);

    for (const addon of this.orderAddons) {
      if (this.orderAddonIds.has(addon.id) && addon.orderFields?.length) {
        this.orderAddonConfigs = {
          ...this.orderAddonConfigs,
          [addon.id]: Object.fromEntries(
            addon.orderFields.map((field) => {
              const chosen = this.orderCartPrefill?.addonConfigs?.[addon.id]?.[field.key];

              return [field.key, field.options?.some(({ value }) => value === chosen) ? (chosen ?? '') : ''];
            }),
          ),
        };
      }
    }
  }

  onOrderPlanIdChange(): void {
    this.orderWizardStepIndex.set(0);
    this.orderShippingPreview.set(null);
    this.startOrderPlanFields();
    this.syncOrderProviderState();
    this.syncOrderProvisioningLocationState();
    this.syncOrderServerTypeState();
    this.syncOrderProvisioningOptions();
    this.syncOrderAddons();
    this.syncOrderPlanArticles();
    this.syncOrderPricingPreview();
  }

  // ---- Plan fields of a contributor (plans that do not deliver a server) ----

  /** Wizard step of the chosen plan's service kind; it replaces the server, account and setup choices. */
  orderPlanFields(): OrderPlanFields | null {
    return this.contributedPlanFields[this.getCurrentOrderPlan()?.serviceKind ?? 'server'] ?? null;
  }

  private startOrderPlanFields(config: Record<string, unknown> | null = null): void {
    const plan = this.getCurrentOrderPlan();

    this.orderPlanFieldsState.set(null);
    this.orderPlanFieldsContext.set(
      plan && this.orderPlanFields()
        ? {
            plan,
            config,
            dialogHost: this.orderDialogHost,
            dialogToggled: (open) => this.onOrderPlanFieldsDialog(open),
            changed: (state) => this.onOrderPlanFieldsChange(state),
          }
        : null,
    );
  }

  private onOrderPlanFieldsChange(state: OrderPlanFieldsState): void {
    const previous = JSON.stringify(this.orderPlanFieldsState()?.pricingConfig ?? null);

    this.orderPlanFieldsState.set(state);

    if (JSON.stringify(state.pricingConfig) !== previous) {
      this.syncOrderPricingPreview();
    }
  }

  /** The wizard is hidden while a dialog of the fields is open; its state is kept. */
  private onOrderPlanFieldsDialog(open: boolean): void {
    if (open) {
      this.orderModalSwap.suspended = true;
      this.orderPlanModalOpen.set(false);
    } else {
      setTimeout(
        () =>
          restoreUnderlyingBillingModal({ underlyingOpen: this.orderPlanModalOpen, swapState: this.orderModalSwap }),
        BILLING_MODAL_TRANSITION_MS,
      );
    }
  }

  /** Plan ships goods: `GET /shop/plan-articles/{planId}` (included goods with stock status) and a delivery address. */
  private syncOrderPlanArticles(): void {
    this.orderPlanArticlesSubscription?.unsubscribe();
    this.orderPlanArticlesSubscription = null;
    this.orderPlanArticles.set(null);
    this.orderPlanArticlesLoading.set(false);

    const plan = this.getCurrentOrderPlan();

    if (!plan?.requiresDeliveryAddress) {
      return;
    }

    this.orderPlanArticlesLoading.set(true);
    this.shopFacade.loadPlanArticles(plan.id);
    this.orderPlanArticlesSubscription = combineLatest([
      this.shopFacade.planArticles$(plan.id),
      this.shopFacade.planArticlesLoading$(plan.id),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([planArticles, loading]) => {
        this.orderPlanArticles.set(planArticles ?? null);
        this.orderPlanArticlesLoading.set(loading);
        this.cdr.markForCheck();
      });
  }

  orderPlanRequiresDelivery(plan: ServicePlanResponse | null | undefined): boolean {
    return plan?.requiresDeliveryAddress === true;
  }

  orderPlanNeedsConfirmation(plan: ServicePlanResponse | null | undefined): boolean {
    return plan?.orderHandling === 'confirmation';
  }

  isOncePlan(plan: ServicePlanResponse | null | undefined): boolean {
    return plan?.billingIntervalType === 'once';
  }

  /**
   * A good of the plan cannot be delivered, not even as a backorder (also when it is short and the plan cannot be
   * backordered: confirmation-first plans and plans without a service type): the order is blocked.
   */
  orderGoodsOutOfStock(): boolean {
    const planArticles = this.orderPlanArticles();

    return (
      (!!planArticles &&
        (planArticles.stockStatus === 'out_of_stock' ||
          planArticles.articles.some((entry) => entry.article.stockStatus === 'out_of_stock'))) ||
      (this.orderGoodsShort() && !this.orderGoodsBackorderable())
    );
  }

  /** A good of the plan is short and the order may become a backorder. */
  orderGoodsOnBackorder(): boolean {
    return this.orderGoodsShort() && this.orderGoodsBackorderable();
  }

  /** A good of the plan is short (the articles allow backorders). */
  private orderGoodsShort(): boolean {
    const planArticles = this.orderPlanArticles();

    return (
      !!planArticles &&
      (planArticles.stockStatus === 'backorder' ||
        planArticles.articles.some((entry) => entry.article.stockStatus === 'backorder'))
    );
  }

  /** Short goods are backordered only for instant plans with a service type (as the backend decides). */
  private orderGoodsBackorderable(): boolean {
    return this.orderSupportsBackorder() && !this.orderPlanNeedsConfirmation(this.getCurrentOrderPlan());
  }

  /** Backorders need a service type: billing-only plans provision nothing, so the option is hidden and not sent. */
  orderSupportsBackorder(): boolean {
    const plan = this.getCurrentOrderPlan();

    return !!plan && !!plan.serviceTypeId?.trim() && !isNoneServiceTypeId(plan.serviceTypeId);
  }

  /** Plans that ship goods need loaded goods in stock (or backorder) and a saved delivery address. */
  isOrderGoodsReady(): boolean {
    const plan = this.getCurrentOrderPlan();

    if (!plan?.requiresDeliveryAddress) {
      return true;
    }

    // The delivery address is chosen once for the whole cart on the checkout page.
    return !this.orderPlanArticlesLoading() && !this.orderGoodsOutOfStock();
  }

  openDeliveryAddressesModal(): void {
    this.orderTypeReturn = null;
    showBillingModal(this.deliveryAddressesModalOpen);
  }

  onDeliveryAddressesModalClosed(): void {
    restoreUnderlyingBillingModal({ underlyingOpen: this.orderPlanModalOpen, swapState: this.orderModalSwap });
    this.onOrderModalDismissed('deliveryAddresses');
  }

  isOrderAddonSelected(addonId: string): boolean {
    return this.orderAddonIds.has(addonId);
  }

  /** Options to show: options only orderable as children appear while something requires them (locked). */
  visibleOrderAddons(): PlanAddonOptionDto[] {
    return visibleOrderAddonOptions(this.orderAddons, this.orderAddonIds);
  }

  /** Required by the plan, the provisioning option or a selected parent addon: cannot be deselected. */
  isOrderAddonLocked(addonId: string): boolean {
    return this.orderAddonLocks.has(addonId);
  }

  /** "Required by ..." for addons locked by a parent addon or the provisioning option (null for plan-mandatory). */
  orderAddonLockHint(addonId: string): string | null {
    return orderAddonLockHint(this.orderAddonLocks.get(addonId), this.orderAddons);
  }

  isOrderAddonInvalid(addonId: string): boolean {
    const addon = this.orderAddons.find((entry) => entry.id === addonId);

    if (!addon || !this.isOrderAddonSelected(addonId)) {
      return false;
    }

    // Without customer provider selection the plan's effective provider applies (not "no provider", which would
    // wrongly flag every provider-restricted add-on).
    const plan = this.getCurrentOrderPlan();
    const provider = this.orderHasProviderSelection()
      ? this.orderProvisioningProvider
      : ((plan ? this.resolveOrderProviderId(plan, this.serviceTypes()) : null) ?? '');

    return !isAddonCompatibleWithProvider(addon, provider);
  }

  hasInvalidSelectedOrderAddons(): boolean {
    return this.orderAddons.some((addon) => this.isOrderAddonInvalid(addon.id));
  }

  toggleOrderAddon(addonId: string, checked: boolean): void {
    if (!checked && this.isOrderAddonLocked(addonId)) {
      return;
    }

    const addon = this.orderAddons.find((entry) => entry.id === addonId);

    if (checked && addon && this.isOrderAddonOsIncompatible(addon)) {
      return;
    }

    if (checked) {
      this.orderAddonPicks.add(addonId);
      this.syncMandatoryOrderAddonSelection([addonId]);
    } else {
      this.orderAddonPicks.delete(addonId);
      this.syncMandatoryOrderAddonSelection();
    }

    this.clampOrderWizardStepIndex();
    this.syncOrderPricingPreview();
  }

  setOrderAddonConfigValue(addonId: string, key: string, value: string): void {
    this.orderAddonConfigs = {
      ...this.orderAddonConfigs,
      [addonId]: {
        ...(this.orderAddonConfigs[addonId] ?? {}),
        [key]: value,
      },
    };
  }

  getOrderAddonConfigValue(addonId: string, key: string): string {
    return this.orderAddonConfigs[addonId]?.[key] ?? '';
  }

  showOrderAddonFields(addon: PlanAddonOptionDto): boolean {
    return this.isOrderAddonSelected(addon.id) && (addon.orderFields?.length ?? 0) > 0;
  }

  selectedOrderAddonsWithConfigFields(): PlanAddonOptionDto[] {
    return this.orderAddons.filter((addon) => this.showOrderAddonFields(addon));
  }

  hasSelectedOrderAddonConfigFields(): boolean {
    return this.selectedOrderAddonsWithConfigFields().length > 0;
  }

  orderAddonConfigCardTitle(addonName: string): string {
    return $localize`:@@featureSubscriptions-addonConfigCardTitle:Add-on: ${addonName}:addonName:`;
  }

  selectedOrderAddons(): PlanAddonOptionDto[] {
    return this.orderAddons.filter((addon) => this.orderAddonIds.has(addon.id));
  }

  hasOrderSummaryMeters(plan: ServicePlanResponse | null | undefined): boolean {
    if ((plan?.meters?.length ?? 0) > 0) {
      return true;
    }

    return this.selectedOrderAddons().some((addon) => (addon.meters?.length ?? 0) > 0);
  }

  formatOrderAddonsSummary(): string {
    return this.selectedOrderAddons()
      .map((addon) => addon.name)
      .join(', ');
  }

  onOrderServerTypeChange(): void {
    this.syncOrderPricingPreview();
  }

  onOrderLocationChange(): void {
    const plan = this.getCurrentOrderPlan();
    const chosen = this.orderProvisioningServerType;

    // Server types and prices of the new region; the price follows once they are loaded.
    if (plan?.allowCustomerServerTypeSelection === true && this.orderServerTypeRegion(plan)) {
      this.syncOrderServerTypeState(chosen);

      return;
    }

    this.syncOrderPricingPreview();
  }

  /** Region the order's server types are loaded for; undefined when they do not depend on it. */
  private orderServerTypeRegion(plan: ServicePlanResponse): string | undefined {
    const providerId = this.resolveOrderProviderId(plan, this.serviceTypes());
    const provider = this.providerDetails().find((entry) => entry.id === providerId);

    return plan.allowCustomerLocationSelection && serverTypesDependOnRegion(plan, provider)
      ? this.orderProvisioningLocation.trim() || undefined
      : undefined;
  }

  onOrderProviderChange(): void {
    const plan = this.getCurrentOrderPlan();
    const willReloadServerTypes = plan?.allowCustomerServerTypeSelection === true;

    this.syncOrderProvisioningLocationState();
    this.syncOrderServerTypeState();

    // When server types reload for the new provider, pricing refreshes after that catalog loads.
    if (!willReloadServerTypes) {
      this.syncOrderPricingPreview();
    }
  }

  orderProviderOptions(): string[] {
    const plan = this.getCurrentOrderPlan();

    if (!plan?.allowCustomerProviderSelection || this.orderPlanFields()) {
      return [];
    }

    return this.selectableProvidersForOrder(plan, this.serviceTypes());
  }

  orderHasProviderSelection(): boolean {
    return this.orderProviderOptions().length > 0;
  }

  orderProviderLabel(providerId: string, providers: ProviderDetail[] | null | undefined): string {
    return getProviderDisplayName(providerId, providers);
  }

  formatOrderProviderSummary(providers: ProviderDetail[] | null | undefined): string {
    return this.orderProviderLabel(this.orderProvisioningProvider, providers);
  }

  orderHasInfrastructureStep(): boolean {
    const plan = this.getCurrentOrderPlan();

    if (!plan || this.orderPlanFields()) {
      return false;
    }

    if (this.orderHasProviderSelection() || this.orderHasCloudAccountChoice()) {
      return true;
    }

    if (plan.allowCustomerServerTypeSelection) {
      return true;
    }

    return plan.allowCustomerLocationSelection;
  }

  private getCurrentOrderPlan(): ServicePlanResponse | null {
    return this.servicePlans().find((entry) => entry.id === this.orderPlanId.trim()) ?? null;
  }

  orderHasProvisioningConfigurationContent(): boolean {
    if (!this.orderPlanId.trim()) {
      return false;
    }

    if (this.orderProvisioningOptionsLoading || this.orderProvisioningOptionsError) {
      return true;
    }

    if (this.orderProvisioningOptions.length === 0) {
      return false;
    }

    if (this.showOrderProvisioningPicker()) {
      return true;
    }

    if (this.showCustomOrderConfiguration(null)) {
      return (
        this.orderCustomOrderFieldsLoading || this.orderCustomOrderFieldsError || this.orderCustomOrderFields.length > 0
      );
    }

    return this.showIntegratedOrderConfiguration(null);
  }

  orderHasConfigurationStep(): boolean {
    return (
      this.orderHasProvisioningConfigurationContent() ||
      this.hasSelectedOrderAddonConfigFields() ||
      this.showOrderOsImagePicker()
    );
  }

  getOrderWizardSteps(): OrderWizardStep[] {
    const steps: OrderWizardStep[] = [
      {
        id: 'plan',
        label: $localize`:@@featureSubscriptions-orderStepPlanAddons:Plan & add-ons`,
      },
    ];
    const fields = this.orderPlanFields();

    if (fields) {
      steps.push({ id: 'fields', label: fields.stepLabel });
    }

    if (this.orderHasInfrastructureStep()) {
      steps.push({
        id: 'infrastructure',
        label: $localize`:@@featureSubscriptions-orderStepInfrastructure:Server & region`,
      });
    }

    if (this.orderHasConfigurationStep()) {
      steps.push({
        id: 'configuration',
        label: $localize`:@@featureSubscriptions-orderStepConfiguration:Configuration`,
      });
    }

    steps.push({ id: 'summary', label: $localize`:@@featureSubscriptions-orderStepSummary:Summary` });

    return steps;
  }

  getActiveOrderWizardStepId(): OrderWizardStepId {
    return this.getOrderWizardSteps()[this.orderWizardStepIndex()]?.id ?? 'plan';
  }

  isOrderWizardStepComplete(stepIndex: number): boolean {
    if (this.orderOrderComplete()) {
      return true;
    }

    return stepIndex < this.orderWizardStepIndex();
  }

  isOrderWizardStepActive(stepIndex: number): boolean {
    return !this.orderOrderComplete() && stepIndex === this.orderWizardStepIndex();
  }

  /** Back goes through the steps and from the first step back to the plan catalog (not when editing a cart line). */
  showOrderWizardBackButton(): boolean {
    return !this.orderOrderComplete() && (this.orderWizardStepIndex() > 0 || this.orderEditingCartItemId() === null);
  }

  showOrderWizardNextButton(): boolean {
    return !this.orderOrderComplete() && this.getActiveOrderWizardStepId() !== 'summary';
  }

  showOrderWizardSubmitButton(): boolean {
    return !this.orderOrderComplete() && this.getActiveOrderWizardStepId() === 'summary';
  }

  canAdvanceOrderWizardStep(): boolean {
    switch (this.getActiveOrderWizardStepId()) {
      case 'plan':
        return Boolean(this.orderPlanId.trim());
      case 'fields':
        return this.orderPlanFieldsState()?.valid === true;
      case 'infrastructure':
        return this.isOrderInfrastructureStepReady();
      case 'configuration':
        return this.isOrderProvisioningReady() && this.areOrderAddonConfigsReady() && this.isOrderOsImageReady();
      case 'summary':
        return false;
      default:
        return false;
    }
  }

  goOrderWizardNext(): void {
    if (!this.canAdvanceOrderWizardStep()) {
      return;
    }

    const maxIndex = this.getOrderWizardSteps().length - 1;

    if (this.orderWizardStepIndex() < maxIndex) {
      this.orderWizardStepIndex.update((index) => index + 1);
      this.scrollOrderPlanModalToTop();
    }
  }

  private clampOrderWizardStepIndex(): void {
    const maxIndex = Math.max(0, this.getOrderWizardSteps().length - 1);

    if (this.orderWizardStepIndex() > maxIndex) {
      this.orderWizardStepIndex.set(maxIndex);
    }
  }

  goOrderWizardBack(): void {
    if (this.orderWizardStepIndex() > 0) {
      this.orderWizardStepIndex.update((index) => index - 1);
      this.scrollOrderPlanModalToTop();

      return;
    }

    if (this.orderEditingCartItemId() === null) {
      this.orderPlanCatalogOpen.set(true);
      this.scrollOrderPlanModalToTop();
    }
  }

  private scrollOrderPlanModalToTop(): void {
    const scrollEl = this.orderPlanModalScroll?.nativeElement;

    if (!scrollEl) {
      return;
    }

    queueMicrotask(() => scrollEl.scrollTo({ top: 0 }));
  }

  private scrollModifyConfigModalToTop(): void {
    const scrollEl = this.modifyConfigModalScroll?.nativeElement;

    if (!scrollEl) {
      return;
    }

    queueMicrotask(() => scrollEl.scrollTo({ top: 0 }));
  }

  isOrderInfrastructureStepReady(): boolean {
    if (this.orderServerTypesLoading) {
      return false;
    }

    const plan = this.getCurrentOrderPlan();
    const needsProvider = this.orderHasProviderSelection();
    const needsServerType = Boolean(plan?.allowCustomerServerTypeSelection) && this.orderServerTypeOptions.length > 0;
    const needsLocation =
      Boolean(plan?.allowCustomerLocationSelection) &&
      this.orderGeographyFieldKey != null &&
      this.orderLocationOptions.length > 0;

    if (needsProvider && !this.orderProvisioningProvider.trim()) {
      return false;
    }

    if (this.orderCloudAccountsLoading() || (this.orderCloudAccountRequired() && !this.orderCloudAccountId.trim())) {
      return false;
    }

    if (needsServerType && !this.orderProvisioningServerType.trim()) {
      return false;
    }

    if (needsLocation && !this.orderProvisioningLocation.trim()) {
      return false;
    }

    return true;
  }

  onOrderPlanModalHidden(): void {
    if (this.orderOrderComplete() || this.orderAddedToCart) {
      this.orderAddedToCart = false;
      this.resetOrderFormState();
    }

    this.resetOrderRequestedConfig();
  }

  private resetOrderFormState(): void {
    this.orderPlanId = '';
    this.orderCloudAccountId = '';
    this.orderCloudAccountChoices.set([]);
    this.orderCloudAccountsServiceTypeId = null;
    this.resetOrderPlanCatalog();
    this.orderShippingPreview.set(null);
    this.orderPricingPreview.set(null);
    this.orderEditingCartItemId.set(null);
    this.orderCartPrefill = null;
    this.orderKeptSecrets = new Set();
    this.orderCartSubmitting.set(false);
    this.orderCartError.set(null);
    this.orderAddons = [];
    this.orderAddonIds = new Set();
    this.orderAddonPicks = new Set();
    this.orderAddonLocks = new Map();
    this.pendingOrderProvisioningChildren = null;
    this.orderAddonConfigs = {};
    this.orderAddonsLoading = false;
    this.orderPricingLoading = false;
    this.orderPlanFieldsContext.set(null);
    this.orderPlanFieldsState.set(null);
    this.orderWizardStepIndex.set(0);
    this.orderOrderComplete.set(false);
    this.orderSubmittedNeedsConfirmation = false;
    this.orderPlanArticlesSubscription?.unsubscribe();
    this.orderPlanArticlesSubscription = null;
    this.orderPlanArticles.set(null);
    this.orderPlanArticlesLoading.set(false);
  }

  formatOrderServerTypeSummary(): string {
    const selected = this.orderServerTypeOptions.find((entry) => entry.id === this.orderProvisioningServerType);

    return selected ? this.formatServerTypeOptionLabel(selected) : this.orderProvisioningServerType;
  }

  private syncOrderPricingPreview(): void {
    const planId = this.orderPlanId?.trim();
    const requestId = ++this.orderPricingRequestId;

    if (!planId || this.orderServerTypesLoading) {
      if (!planId) {
        this.orderPricingPreview.set(null);
        this.orderPricingLoading = false;
      }

      return;
    }

    const fields = this.orderPlanFields();
    const fieldsPricing = this.orderPlanFieldsState()?.pricingConfig ?? null;

    if (fields && !fieldsPricing) {
      this.orderPricingPreview.set(null);
      this.orderPricingLoading = false;

      return;
    }

    this.syncMandatoryOrderAddonSelection();

    const requestedConfig: Record<string, unknown> = { ...fieldsPricing };

    this.attachOrderProvider(requestedConfig);

    if (this.orderProvisioningServerType?.trim()) {
      requestedConfig['serverType'] = this.orderProvisioningServerType.trim();
    }

    this.orderPricingLoading = true;

    const addonIds = [...this.orderAddonIds];

    this.availabilityService.previewPricing({ planId, requestedConfig, addonIds }).subscribe({
      next: (response) => {
        if (requestId !== this.orderPricingRequestId) {
          return;
        }

        this.orderPricingPreview.set(response);
        this.orderPricingLoading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        if (requestId !== this.orderPricingRequestId) {
          return;
        }

        this.orderPricingPreview.set(null);
        this.orderPricingLoading = false;
        this.cdr.detectChanges();
      },
    });
  }

  private syncOrderAddons(): void {
    const planId = this.orderPlanId.trim();

    this.orderAddons = [];
    this.orderAddonIds = new Set();
    this.orderAddonPicks = new Set();
    this.orderAddonLocks = new Map();
    this.orderAddonConfigs = {};

    if (!planId) {
      this.orderAddonsLoading = false;

      return;
    }

    // One-time plans offer no add-ons (add-ons always recur; the API rejects them).
    if (this.isOncePlan(this.getCurrentOrderPlan())) {
      this.orderAddonsLoading = false;

      return;
    }

    this.orderAddonsLoading = true;
    this.servicePlansService
      .getOrderAddons(planId)
      .pipe(take(1))
      .subscribe({
        next: (addons) => {
          if (planId !== this.orderPlanId.trim()) return;

          this.orderAddons = addons.map((addon) => ({
            ...addon,
            orderFields: addon.orderFields ?? [],
            mandatory: addon.mandatory === true,
            compatibleProviders: addon.compatibleProviders ?? [],
          }));
          this.orderAddonsLoading = false;
          this.applyCartPrefillAddons();
          this.syncMandatoryOrderAddonSelection();
          this.cdr.detectChanges();
          this.syncOrderPricingPreview();
        },
        error: () => {
          if (planId !== this.orderPlanId.trim()) return;

          this.orderAddons = [];
          this.orderAddonsLoading = false;
          this.cdr.detectChanges();
        },
      });
  }

  /**
   * Resolves the addon selection from the customer's picks: plan-mandatory addons and mandatory children (of the
   * provisioning option and of selected addons) are added and locked, children of newly ticked addons are selected,
   * released children are dropped and order fields of newly selected addons start empty. Waits for the options.
   */
  private syncMandatoryOrderAddonSelection(newlyChecked?: string[]): void {
    if (this.orderAddonsLoading || this.orderAddons.length === 0) {
      return;
    }

    if (this.pendingOrderProvisioningChildren) {
      this.orderAddonPicks = switchProvisioningOptionPicks(
        this.orderAddonPicks,
        undefined,
        this.pendingOrderProvisioningChildren,
        this.orderAddons,
      );
      this.pendingOrderProvisioningChildren = null;
    }

    const state = resolveOrderAddonState({
      picks: this.orderAddonPicks,
      options: this.orderAddons,
      provisioningChildAddons: this.getSelectedOrderProvisioningOption()?.childAddons,
      newlyChecked,
    });

    this.orderAddonPicks = state.picks;
    this.orderAddonLocks = state.locked;
    this.orderAddonIds = new Set(state.addonIds);
    this.orderAddonConfigs = syncOrderAddonConfigs(state.addonIds, this.orderAddons, this.orderAddonConfigs);
  }

  /** Releases the previous provisioning option's children and pre-selects the next option's optional children. */
  private switchOrderProvisioningChildren(
    previous: ChildAddonLink[] | undefined,
    next: ChildAddonLink[] | undefined,
  ): void {
    if (this.orderAddonsLoading || this.orderAddons.length === 0) {
      for (const link of previous ?? []) {
        this.orderAddonPicks.delete(link.addonId);
      }

      this.pendingOrderProvisioningChildren = next ?? null;

      return;
    }

    this.pendingOrderProvisioningChildren = null;
    this.orderAddonPicks = switchProvisioningOptionPicks(this.orderAddonPicks, previous, next, this.orderAddons);
    this.syncMandatoryOrderAddonSelection();
  }

  private areOrderAddonConfigsReady(): boolean {
    for (const addonId of this.orderAddonIds) {
      const addon = this.orderAddons.find((entry) => entry.id === addonId);

      if (!addon?.orderFields?.length) {
        continue;
      }

      for (const field of addon.orderFields) {
        if (
          field.required &&
          !(this.orderAddonConfigs[addonId]?.[field.key] ?? '').trim() &&
          !this.isKeptOrderSecret(`addon:${addonId}.${field.key}`)
        ) {
          return false;
        }
      }
    }

    return true;
  }

  private buildOrderAddonConfigs(): Record<string, Record<string, string>> | undefined {
    const result: Record<string, Record<string, string>> = {};

    for (const addonId of this.orderAddonIds) {
      const addon = this.orderAddons.find((entry) => entry.id === addonId);

      if (!addon?.orderFields?.length) {
        continue;
      }

      const env: Record<string, string> = {};

      for (const field of addon.orderFields) {
        const value = (this.orderAddonConfigs[addonId]?.[field.key] ?? '').trim();

        if (value || field.required) {
          env[field.key] = value;
        }
      }

      if (Object.keys(env).length > 0) {
        result[addonId] = env;
      }
    }

    return Object.keys(result).length > 0 ? result : undefined;
  }

  showOrderProvisioningPicker(): boolean {
    return this.orderProvisioningOptions.length > 1;
  }

  /** Loads the OS image catalog of the effective provider (plan / provider changes); keeps it when unchanged. */
  private syncOrderOsImageCatalog(): void {
    const plan = this.orderPlanFields() ? null : this.getCurrentOrderPlan();
    const providerId =
      plan?.serviceTypeId && !isNoneServiceTypeId(plan.serviceTypeId)
        ? this.resolveOrderProviderId(plan, this.serviceTypes())
        : null;
    // Without customer server type selection the server type is fixed: the catalog is filtered by its architecture.
    const fixedServerType =
      plan && providerId && plan.allowCustomerServerTypeSelection !== true
        ? this.resolvePlanDefaultServerType(plan.providerConfigDefaults ?? {}, providerId)
        : '';
    const key = plan && providerId ? `${plan.id}|${providerId}|${fixedServerType}|${this.orderCloudAccountId}` : '';

    if (key === this.orderOsImageCatalogKey) {
      return;
    }

    const requestId = ++this.orderOsImageRequestId;

    this.orderOsImageCatalogKey = key;
    this.orderOsImageCatalog = [];
    this.orderOsImage = this.cartPrefillString('osImage') ?? '';

    if (!plan || !providerId) {
      this.orderOsImageCatalogLoading = false;

      return;
    }

    this.orderOsImageCatalogLoading = true;
    this.serviceTypesService
      .getProviderOsImages(providerId, plan.serviceTypeId ?? undefined, {
        serverType: fixedServerType || null,
        customerCloudAccountId: this.orderAccountOfProvider(providerId),
      })
      .subscribe({
        next: (images) => {
          if (requestId !== this.orderOsImageRequestId) return;

          this.orderOsImageCatalog = images;
          this.orderOsImageCatalogLoading = false;
          this.clampOrderWizardStepIndex();
          this.cdr.detectChanges();
        },
        error: () => {
          if (requestId !== this.orderOsImageRequestId) return;

          this.orderOsImageCatalog = [];
          this.orderOsImageCatalogLoading = false;
          this.clampOrderWizardStepIndex();
          this.cdr.detectChanges();
        },
      });
  }

  /** Catalog, server type architecture, region, plan and provider of the current order (no option / addons). */
  private orderOsImageBaseContext(): Omit<OrderOsImageContext, 'option' | 'addons'> {
    const plan = this.getCurrentOrderPlan();
    const providerId = plan ? this.resolveOrderProviderId(plan, this.serviceTypes()) : null;
    const defaults = plan?.providerConfigDefaults ?? {};
    const serverTypeId =
      this.orderProvisioningServerType.trim() || this.resolvePlanDefaultServerType(defaults, providerId);
    const region =
      this.orderProvisioningLocation.trim() ||
      this.resolvePlanDefaultGeography(defaults, providerId, this.orderGeographyFieldKey ?? 'location');

    return {
      catalog: this.orderOsImageCatalog,
      architecture: this.orderServerTypeOptions.find((entry) => entry.id === serverTypeId)?.architecture ?? null,
      region: region || null,
      plan,
      providerId,
    };
  }

  /** Addons that count for OS compatibility: selected ones (with mandatory / implied children) the order keeps. */
  private orderOsImageAddons(): PlanAddonOptionDto[] {
    return this.selectedOrderAddons().filter((addon) => !this.isOrderAddonInvalid(addon.id));
  }

  /** Picker entries, selectable ids and preselection for the current order state. */
  orderOsImageResolution(): OrderOsImageResolution {
    return resolveOrderOsImages({
      ...this.orderOsImageBaseContext(),
      option: this.getSelectedOrderProvisioningOption(),
      addons: this.orderOsImageAddons(),
    });
  }

  /** Image the order uses: the customer's choice while selectable, else the preselection. */
  orderEffectiveOsImage(): string {
    return effectiveOrderOsImage(this.orderOsImageResolution(), this.orderOsImage);
  }

  /** The provider offers OS images (catalog loading or loaded). */
  orderHasOsImages(): boolean {
    return Boolean(this.orderPlanId.trim()) && (this.orderOsImageCatalogLoading || this.orderOsImageCatalog.length > 0);
  }

  /** Customers choose the image (plan flag on and the provider offers images). */
  showOrderOsImagePicker(): boolean {
    return isOrderOsImageSelectionEnabled(this.getCurrentOrderPlan()) && this.orderHasOsImages();
  }

  onOrderOsImageChange(imageId: string): void {
    this.orderOsImage = imageId ?? '';
  }

  /** Label of the image the order uses ('' when unknown). */
  orderOsImageSummaryLabel(): string {
    const id = this.orderEffectiveOsImage();

    if (!id) {
      return '';
    }

    return this.orderOsImageCatalog.find((image) => image.id === id)?.label || formatOsImageLabel(id);
  }

  /** No image fits the option and add-ons (only once the catalog is known). */
  orderOsImageUnavailable(): boolean {
    return (
      !this.orderOsImageCatalogLoading &&
      this.orderOsImageCatalog.length > 0 &&
      this.orderOsImageResolution().selectable.length === 0
    );
  }

  isOrderOsImageReady(): boolean {
    if (!this.orderHasOsImages()) {
      return true;
    }

    return !this.orderOsImageCatalogLoading && !this.orderOsImageUnavailable();
  }

  /** A provisioning option leaves no image with the currently selected add-ons. */
  isOrderProvisioningOptionOsIncompatible(option: OrderProvisioningOption): boolean {
    return !hasOrderOsImageFor({ ...this.orderOsImageBaseContext(), addons: this.orderOsImageAddons() }, option);
  }

  /** An unselected add-on fits no image of any provisioning option of the plan. */
  isOrderAddonOsIncompatible(addon: PlanAddonOptionDto): boolean {
    if (this.isOrderAddonSelected(addon.id)) {
      return false;
    }

    return !addonFitsAnyOrderOsImage(this.orderOsImageBaseContext(), this.orderProvisioningOptions, addon);
  }

  showCustomOrderConfiguration(_plan: ServicePlanResponse | null | undefined): boolean {
    return this.getSelectedOrderProvisioningOption()?.type === 'custom';
  }

  showIntegratedOrderConfiguration(_plan: ServicePlanResponse | null | undefined): boolean {
    return this.getSelectedOrderProvisioningOption()?.type === 'integrated';
  }

  showNoProvisioningOrderConfiguration(_plan: ServicePlanResponse | null | undefined): boolean {
    return this.getSelectedOrderProvisioningOption()?.type === 'none';
  }

  onOrderProvisioningOptionKeyChange(optionKey: string): void {
    const previous = this.getSelectedOrderProvisioningOption();

    this.orderProvisioningOptionKey = optionKey;
    const option = this.orderProvisioningOptions.find((entry) => entry.optionKey === optionKey);

    if (option) {
      this.applyOrderProvisioningOption(option);
    }

    this.switchOrderProvisioningChildren(previous?.childAddons, option?.childAddons);
    this.clampOrderWizardStepIndex();
    this.syncOrderPricingPreview();
  }

  getSelectedOrderProvisioningOption(): OrderProvisioningOption | null {
    return this.orderProvisioningOptions.find((option) => option.optionKey === this.orderProvisioningOptionKey) ?? null;
  }

  isOrderProvisioningReady(): boolean {
    if (!this.orderPlanId?.trim()) {
      return false;
    }

    if (this.orderProvisioningOptionsLoading || this.orderProvisioningOptionsError) {
      return false;
    }

    if (this.showCustomOrderConfiguration(null)) {
      if (this.orderCustomOrderFieldsLoading || this.orderCustomOrderFieldsError) {
        return false;
      }

      for (const field of this.orderCustomOrderFields) {
        if (
          field.required &&
          !(this.orderCustomEnv[field.key] ?? '').trim() &&
          !this.isKeptOrderSecret(`env.${field.key}`)
        ) {
          return false;
        }
      }
    }

    if (this.orderProvisioningOptions.length > 1 && !this.orderProvisioningOptionKey.trim()) {
      return false;
    }

    return true;
  }

  /** Order fields carrying credentials are masked; the API never returns their values. */
  isSecretOrderField(field: ScriptOrderField): boolean {
    const key = field.key.toLowerCase();

    return key.includes('password') || key.includes('secret') || key.includes('token');
  }

  showOrderFieldDescription(field: ScriptOrderField): boolean {
    const description = field.description?.trim();

    if (!description) {
      return false;
    }

    return description.toLowerCase() !== field.label.trim().toLowerCase();
  }

  private syncOrderProvisioningOptions(): void {
    const planId = this.orderPlanFields() ? '' : this.orderPlanId?.trim();
    const requestId = ++this.orderProvisioningRequestId;

    this.orderProvisioningOptions = [];
    this.orderProvisioningOptionKey = '';
    this.pendingOrderProvisioningChildren = null;
    this.orderCustomOrderFields = [];
    this.orderCustomEnv = {};
    this.orderCustomOrderFieldsLoading = false;
    this.orderCustomOrderFieldsError = false;
    this.orderProvisioningOptionsError = false;

    if (!planId) {
      this.orderProvisioningOptionsLoading = false;

      return;
    }

    this.orderProvisioningOptionsLoading = true;

    this.servicePlansService.getOrderProvisioningOptions(planId).subscribe({
      next: (options) => {
        if (requestId !== this.orderProvisioningRequestId) {
          return;
        }

        this.orderProvisioningOptions = options;
        this.orderProvisioningOptionsLoading = false;
        this.orderProvisioningOptionsError = false;

        if (options.length > 0) {
          const option = this.cartPrefillProvisioningOption(options) ?? options[0];

          this.orderProvisioningOptionKey = option.optionKey;
          this.applyOrderProvisioningOption(option);
          this.applyCartPrefillIntegratedConfig(option);

          // An edited cart line keeps its stored picks; a new order pre-selects the option's optional children.
          if (this.orderCartPrefill) {
            this.syncMandatoryOrderAddonSelection();
          } else {
            this.switchOrderProvisioningChildren(undefined, option.childAddons);
          }

          this.syncOrderPricingPreview();
        }

        this.clampOrderWizardStepIndex();
        this.cdr.detectChanges();
      },
      error: () => {
        if (requestId !== this.orderProvisioningRequestId) {
          return;
        }

        this.orderProvisioningOptionsLoading = false;
        this.orderProvisioningOptionsError = true;
        this.clampOrderWizardStepIndex();
        this.cdr.detectChanges();
      },
    });
  }

  private applyOrderProvisioningOption(option: OrderProvisioningOption): void {
    if (option.type === 'none') {
      this.orderRequestedConfig = { ...this.orderRequestedConfig, service: 'none' };
      this.orderCustomOrderFields = [];
      this.orderCustomEnv = {};

      return;
    }

    if (option.type === 'custom' && option.scriptId?.trim()) {
      this.orderRequestedConfig = { ...this.orderRequestedConfig, service: 'custom' };
      this.loadCustomOrderFields(option.scriptId.trim());

      return;
    }

    if (option.type === 'integrated' && option.service) {
      // What the stack reads comes from the option (declared by the stack, e.g. manager: api-key and oidc only).
      const stack = {
        productConfigFields: [...(option.productConfigFields ?? [])],
        authenticationMethods: [...(option.authenticationMethods ?? [])],
      };
      const authenticationMethod = supportedOrderAuthMethod(stack, this.orderRequestedConfig.authenticationMethod);

      this.orderRequestedConfig = {
        ...this.orderRequestedConfig,
        ...stack,
        service: option.service,
        authenticationMethod,
      };
      this.authMethod.set(authenticationMethod);

      this.orderCustomOrderFields = [];
      this.orderCustomEnv = {};
    }
  }

  private loadCustomOrderFields(configId: string): void {
    const planId = this.orderPlanId?.trim();

    if (!planId) {
      this.orderCustomOrderFields = [];
      this.orderCustomOrderFieldsLoading = false;
      this.orderCustomOrderFieldsError = false;

      return;
    }

    const requestId = ++this.orderCustomFieldsRequestId;

    this.orderCustomOrderFields = [];
    this.orderCustomEnv = {};
    this.orderCustomOrderFieldsLoading = true;
    this.orderCustomOrderFieldsError = false;

    this.servicePlansService.getScriptOrderFields(planId, configId).subscribe({
      next: (fields) => {
        if (requestId !== this.orderCustomFieldsRequestId) {
          return;
        }

        this.orderCustomOrderFields = fields;
        this.orderCustomEnv = Object.fromEntries(fields.map((field) => [field.key, this.cartPrefillEnv(field.key)]));
        this.orderCustomOrderFieldsLoading = false;
        this.orderCustomOrderFieldsError = false;
        this.cdr.detectChanges();
      },
      error: () => {
        if (requestId !== this.orderCustomFieldsRequestId) {
          return;
        }

        this.orderCustomOrderFields = [];
        this.orderCustomOrderFieldsLoading = false;
        this.orderCustomOrderFieldsError = true;
        this.cdr.detectChanges();
      },
    });
  }

  private attachProvisioningOptionKey(requestedConfig: Record<string, unknown>): void {
    if (this.showOrderProvisioningPicker() && this.orderProvisioningOptionKey.trim()) {
      requestedConfig['provisioningOptionKey'] = this.orderProvisioningOptionKey.trim();
    }
  }

  private attachOrderProvider(requestedConfig: Record<string, unknown>): void {
    if (this.orderHasProviderSelection() && this.orderProvisioningProvider.trim()) {
      requestedConfig['provider'] = this.orderProvisioningProvider.trim();
    }

    attachCustomerCloudAccount(requestedConfig, this.orderHasCloudAccountChoice() ? this.orderCloudAccountId : null);
  }

  // ---- Customer cloud accounts ----

  /** The plan lets (or makes) the customer run the service in their own cloud account. */
  orderHasCloudAccountChoice(): boolean {
    return !this.orderPlanFields() && planAllowsCustomerCloud(this.getCurrentOrderPlan());
  }

  orderCloudAccountRequired(): boolean {
    return !this.orderPlanFields() && planRequiresCustomerCloud(this.getCurrentOrderPlan());
  }

  /** The customer's valid accounts for the plan (providers the plan offers). */
  orderCloudAccountOptions(): CustomerCloudAccountChoice[] {
    const plan = this.getCurrentOrderPlan();
    const providers = plan ? this.resolvePlanAllowedProvidersForOrder(plan, this.serviceTypes()) : [];

    return filterCloudAccountChoices(this.orderCloudAccountChoices(), providers);
  }

  orderCloudAccountSummaryLabel(): string {
    const account = this.orderCloudAccountOptions().find((choice) => choice.id === this.orderCloudAccountId);

    return account
      ? account.name
      : $localize`:@@featureSubscriptions-customerCloudPlatformInfrastructure:Platform infrastructure`;
  }

  /** Catalog card: price when the service runs in the customer's own cloud account (only when it differs). */
  orderPlanCustomerCloudPriceLabel(plan: ServicePlanResponse): string | null {
    if (!customerCloudPriceDiffers(plan)) {
      return null;
    }

    const interval = getBillingIntervalLabel(plan.billingIntervalValue, plan.billingIntervalType);

    return `${this.formatCurrencyAmount(plan.customerCloudCustomerPrice ?? 0, plan.currency)} / ${interval}`;
  }

  onOrderCloudAccountChange(): void {
    const account = this.orderCloudAccountOptions().find((choice) => choice.id === this.orderCloudAccountId);

    // Without the account, its provider may have no platform credentials.
    if (
      !account &&
      this.orderProvisioningProvider &&
      this.orderHasProviderSelection() &&
      !this.orderProviderOptions().includes(this.orderProvisioningProvider)
    ) {
      this.orderProvisioningProvider = this.orderProviderOptions()[0];
      this.onOrderProviderChange();

      return;
    }

    // The account decides the provider: switch the provider selection along.
    if (account && this.orderHasProviderSelection() && account.providerId !== this.orderProvisioningProvider) {
      this.orderProvisioningProvider = account.providerId;
      this.onOrderProviderChange();

      return;
    }

    // Same provider, other account: its catalog may offer other regions, server types and images.
    if (this.orderCatalogAccountId !== this.orderCloudAccountId) {
      const location = this.orderProvisioningLocation;
      const plan = this.getCurrentOrderPlan();

      this.syncOrderProvisioningLocationState(location);
      this.syncOrderServerTypeState(this.orderProvisioningServerType);

      if (plan?.allowCustomerServerTypeSelection === true) {
        return;
      }
    }

    this.applyOrderRegions();
    this.syncOrderPricingPreview();
  }

  /** The chosen account when it belongs to the provider: its catalog is shown instead of the platform's. */
  private orderAccountOfProvider(providerId: string): string | null {
    const account = this.orderCloudAccountChoices().find((choice) => choice.id === this.orderCloudAccountId);

    return account?.providerId === providerId ? account.id : null;
  }

  /** Loads the account choices of the plan's service type and keeps a valid selection. */
  private syncOrderCloudAccountState(): void {
    const plan = this.getCurrentOrderPlan();

    if (this.orderPlanFields() || !planAllowsCustomerCloud(plan) || !plan?.serviceTypeId) {
      this.orderCloudAccountId = '';
      this.orderCloudAccountChoices.set([]);
      this.orderCloudAccountsServiceTypeId = null;

      return;
    }

    const serviceTypeId = plan.serviceTypeId;
    const apply = () => {
      this.orderCloudAccountId = resolveCloudAccountSelection(
        this.orderCloudAccountId,
        this.orderCloudAccountOptions(),
        {
          required: planRequiresCustomerCloud(plan),
          prefill: this.cartPrefillString(CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY),
        },
      );
      this.onOrderCloudAccountChange();
      this.cdr.markForCheck();
    };

    if (this.orderCloudAccountsServiceTypeId === serviceTypeId) {
      apply();

      return;
    }

    this.orderCloudAccountsServiceTypeId = serviceTypeId;
    this.orderCloudAccountsLoading.set(true);
    this.cloudAccountsService
      .choices(serviceTypeId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (choices) => {
          this.orderCloudAccountChoices.set(choices);
          this.orderCloudAccountsLoading.set(false);
          apply();
        },
        error: () => {
          this.orderCloudAccountChoices.set([]);
          this.orderCloudAccountsLoading.set(false);
          apply();
        },
      });
  }

  private syncOrderProviderState(): void {
    this.syncOrderCloudAccountState();

    const plan = this.getCurrentOrderPlan();

    if (!plan?.allowCustomerProviderSelection || this.orderPlanFields()) {
      this.orderProvisioningProvider = '';

      return;
    }

    const allowed = this.selectableProvidersForOrder(plan, this.serviceTypes());

    if (allowed.length === 0) {
      this.orderProvisioningProvider = '';

      return;
    }

    if (!allowed.includes(this.orderProvisioningProvider.trim())) {
      this.orderProvisioningProvider = allowed[0];
    }
  }

  private resolveServiceTypeAllowedProviders(serviceType: ServiceTypeResponse | null | undefined): string[] {
    if (!serviceType) {
      return [];
    }

    const fromList = normalizeAllowedProviders(serviceType.allowedProviders);

    if (fromList.length > 0) {
      return fromList;
    }

    const primary = serviceType.provider?.trim();

    return primary ? [primary] : [];
  }

  /** Providers the order can use: with platform credentials, or the one of the chosen own cloud account. */
  private selectableProvidersForOrder(
    plan: ServicePlanResponse,
    serviceTypes: ServiceTypeResponse[] | null | undefined,
  ): string[] {
    const allowed = this.resolvePlanAllowedProvidersForOrder(plan, serviceTypes);

    if (plan.allowCustomerProviderSelection !== true) {
      return allowed;
    }

    const account = this.orderCloudAccountChoices().find((choice) => choice.id === this.orderCloudAccountId);

    return selectableOrderProviders(plan, allowed, account?.providerId);
  }

  /** Mirrors backend resolvePlanAllowedProviders for order UI. */
  private resolvePlanAllowedProvidersForOrder(
    plan: ServicePlanResponse,
    serviceTypes: ServiceTypeResponse[] | null | undefined,
  ): string[] {
    const serviceType = serviceTypes?.find((entry) => entry.id === plan.serviceTypeId);
    const planAllowedRaw = normalizeAllowedProviders(plan.allowedProviders);

    // Service types may still be loading when the order modal opens; keep plan allowlist provisional.
    if (!serviceType) {
      return planAllowedRaw;
    }

    const typeAllowed = this.resolveServiceTypeAllowedProviders(serviceType);
    const planAllowed = planAllowedRaw.filter((id) => typeAllowed.includes(id));

    if (plan.allowCustomerProviderSelection === true) {
      return planAllowed.length > 0 ? planAllowed : typeAllowed;
    }

    if (planAllowed.length > 0) {
      return planAllowed;
    }

    return typeAllowed[0] ? [typeAllowed[0]] : [];
  }

  private resolveOrderProviderId(
    plan: ServicePlanResponse,
    serviceTypes: ServiceTypeResponse[] | null | undefined,
  ): string | null {
    const allowed = this.selectableProvidersForOrder(plan, serviceTypes);

    if (plan.allowCustomerProviderSelection === true && allowed.length > 0) {
      const chosen = this.orderProvisioningProvider.trim();

      return allowed.includes(chosen) ? chosen : allowed[0];
    }

    return allowed[0] ?? null;
  }

  private resolvePlanDefaultServerType(
    defaults: Record<string, unknown>,
    providerId: string | null | undefined,
  ): string {
    const provider = providerId?.trim() ?? '';
    const byProvider = defaults['serverTypeByProvider'];

    if (provider && byProvider && typeof byProvider === 'object' && !Array.isArray(byProvider)) {
      const mapped = (byProvider as Record<string, unknown>)[provider];

      if (typeof mapped === 'string' && mapped.trim()) {
        return mapped.trim();
      }
    }

    const legacy = defaults['serverType'];

    return typeof legacy === 'string' ? legacy.trim() : '';
  }

  private resolvePlanDefaultGeography(
    defaults: Record<string, unknown>,
    providerId: string | null | undefined,
    field: 'region' | 'location',
  ): string {
    const provider = providerId?.trim() ?? '';
    const byProvider = defaults['geographyByProvider'];

    if (provider && byProvider && typeof byProvider === 'object' && !Array.isArray(byProvider)) {
      const mapped = (byProvider as Record<string, unknown>)[provider];

      if (typeof mapped === 'string' && mapped.trim()) {
        return mapped.trim();
      }
    }

    const fromField = defaults[field];
    const fromRegion = defaults['region'];
    const fromLocation = defaults['location'];

    if (typeof fromField === 'string' && fromField.trim()) {
      return fromField.trim();
    }

    if (typeof fromRegion === 'string' && fromRegion.trim()) {
      return fromRegion.trim();
    }

    if (typeof fromLocation === 'string' && fromLocation.trim()) {
      return fromLocation.trim();
    }

    return '';
  }

  private getProviderSchemaFullForOrder(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    providerId?: string | null,
  ): Record<string, unknown> | null {
    if (
      !serviceTypeId?.trim() ||
      isNoneServiceTypeId(serviceTypeId) ||
      !serviceTypes?.length ||
      !providerDetails?.length
    ) {
      return null;
    }

    const serviceType = serviceTypes.find((st) => st.id === serviceTypeId);

    if (!serviceType) return null;

    const effectiveProviderId =
      providerId?.trim() ||
      normalizeAllowedProviders(serviceType.allowedProviders)[0] ||
      serviceType.provider?.trim() ||
      null;

    if (!effectiveProviderId) return null;

    const detail = providerDetails.find((p) => p.id === effectiveProviderId);

    return (detail?.configSchema as Record<string, unknown>) ?? null;
  }

  /**
   * Resolves geography field + enum options when the plan allows customer location selection.
   */
  private resolveOrderGeography(
    plan: ServicePlanResponse,
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
    providerId?: string | null,
  ): { field: 'region' | 'location'; options: string[] } | null {
    if (!plan.allowCustomerLocationSelection) return null;

    const full = this.getProviderSchemaFullForOrder(serviceTypes, providerDetails, plan.serviceTypeId, providerId);
    const props = full?.['properties'] as Record<string, { type?: string; enum?: unknown[] }> | undefined;

    if (!props) return null;

    const pick = (key: 'region' | 'location'): { field: 'region' | 'location'; options: string[] } | null => {
      const p = props[key];

      if (!p || String(p.type) !== 'string' || !Array.isArray(p.enum)) return null;

      const options = p.enum.filter((x): x is string => typeof x === 'string');

      return options.length > 0 ? { field: key, options } : null;
    };

    return pick('region') ?? pick('location');
  }

  formatOrderLocationLabel(slug: string): string {
    return formatBillingProviderLocationLabel(slug, this.orderLocationCatalog);
  }

  /** Offers the regions of the platform's provider account; every region for the customer's own cloud account. */
  private applyOrderRegions(): void {
    this.orderLocationOptions = this.orderCloudAccountId
      ? this.orderAllLocationOptions
      : offeredRegions(this.orderAllLocationOptions, this.orderLocationCatalog.keys());

    if (
      this.orderLocationOptions.length === 0 ||
      this.orderLocationOptions.includes(this.orderProvisioningLocation.trim())
    ) {
      return;
    }

    this.orderProvisioningLocation = this.orderLocationOptions[0];
    this.onOrderLocationChange();
  }

  /** `keepLocation`: stays selected when still offered. */
  private syncOrderProvisioningLocationState(keepLocation?: string): void {
    const requestId = ++this.orderLocationsRequestId;

    this.orderCatalogAccountId = this.orderCloudAccountId;

    this.orderGeographyFieldKey = null;
    this.orderAllLocationOptions = [];
    this.orderLocationOptions = [];
    this.orderProvisioningLocation = '';
    this.orderLocationCatalog = new Map();

    if (!this.orderPlanId?.trim() || this.orderPlanFields()) return;

    combineLatest([
      this.servicePlans$,
      this.serviceTypesFacade.getServiceTypes$(),
      this.serviceTypesFacade.getProviderDetails$(),
    ])
      .pipe(take(1))
      .subscribe(([plans, serviceTypes, providerDetails]) => {
        const plan = plans.find((p) => p.id === this.orderPlanId);

        if (!plan) return;

        const providerId = this.resolveOrderProviderId(plan, serviceTypes);
        const resolved = this.resolveOrderGeography(plan, serviceTypes ?? [], providerDetails ?? [], providerId);

        if (!resolved) return;

        this.orderGeographyFieldKey = resolved.field;
        this.orderAllLocationOptions = resolved.options;
        this.orderLocationOptions = resolved.options;
        const defaults = plan.providerConfigDefaults ?? {};
        const fromPlanStr = this.resolvePlanDefaultGeography(defaults, providerId, resolved.field);
        const prefilled = keepLocation?.trim() || this.cartPrefillString(resolved.field);

        this.orderProvisioningLocation =
          prefilled && resolved.options.includes(prefilled)
            ? prefilled
            : resolved.options.includes(fromPlanStr)
              ? fromPlanStr
              : (resolved.options[0] ?? '');

        if (providerId) {
          this.serviceTypesService
            .getProviderLocations(providerId, plan.serviceTypeId ?? undefined, this.orderAccountOfProvider(providerId))
            .subscribe({
              next: (locations) => {
                if (requestId !== this.orderLocationsRequestId) {
                  return;
                }

                this.orderLocationCatalog = providerLocationCatalogFromList(locations);
                this.applyOrderRegions();
                this.cdr.markForCheck();
              },
              error: () => {
                if (requestId === this.orderLocationsRequestId) {
                  this.orderLocationCatalog = new Map();
                }
              },
            });
        }
      });
  }

  /** `keepServerType`: stays selected when still offered. */
  private syncOrderServerTypeState(keepServerType?: string): void {
    const requestId = ++this.orderServerTypesRequestId;

    this.syncOrderOsImageCatalog();

    this.orderProvisioningServerType = '';
    this.orderServerTypeOptions = [];
    this.orderServerTypesLoading = false;

    if (!this.orderPlanId?.trim() || this.orderPlanFields()) return;

    combineLatest([this.servicePlans$, this.serviceTypesFacade.getServiceTypes$()])
      .pipe(take(1))
      .subscribe(([plans, serviceTypes]) => {
        if (requestId !== this.orderServerTypesRequestId) {
          return;
        }

        const plan = plans.find((p) => p.id === this.orderPlanId);

        if (!plan?.allowCustomerServerTypeSelection) {
          return;
        }

        const providerId = this.resolveOrderProviderId(plan, serviceTypes);

        if (!providerId) return;

        this.orderServerTypesLoading = true;

        this.serviceTypesService
          .getProviderServerTypes(
            providerId,
            plan.serviceTypeId ?? undefined,
            plan.id,
            this.orderServerTypeRegion(plan),
            this.orderAccountOfProvider(providerId),
          )
          .subscribe({
            next: (types) => {
              if (requestId !== this.orderServerTypesRequestId) {
                return;
              }

              this.orderServerTypeOptions = selectableServerTypes(types, plan.allowedServerTypes);
              const defaults = plan.providerConfigDefaults ?? {};
              const fromPlanStr = this.resolvePlanDefaultServerType(defaults, providerId);
              const options = this.orderServerTypeOptions.map((st) => st.id);
              const prefilled = keepServerType?.trim() || this.cartPrefillString('serverType');

              this.orderProvisioningServerType =
                prefilled && options.includes(prefilled)
                  ? prefilled
                  : options.includes(fromPlanStr)
                    ? fromPlanStr
                    : (options[0] ?? '');
              this.orderServerTypesLoading = false;
              this.clampOrderWizardStepIndex();
              this.syncOrderPricingPreview();
              this.cdr.detectChanges();
            },
            error: () => {
              if (requestId !== this.orderServerTypesRequestId) {
                return;
              }

              this.orderServerTypeOptions = [];
              this.orderProvisioningServerType = '';
              this.orderServerTypesLoading = false;
              this.clampOrderWizardStepIndex();
              this.syncOrderPricingPreview();
              this.cdr.detectChanges();
            },
          });
      });
  }

  /** Enter in a field of an earlier step goes on to the next step; only the summary orders. */
  onOrderFormSubmit(): void {
    if (this.showOrderPlanCatalog()) {
      return;
    }

    if (this.showOrderWizardSubmitButton()) {
      this.onSubmitOrderPlan();
    } else {
      this.goOrderWizardNext();
    }
  }

  onSubmitOrderPlan(): void {
    this.syncMandatoryOrderAddonSelection();

    if (
      !this.orderPlanId?.trim() ||
      !this.areOrderAddonConfigsReady() ||
      !this.isOrderProvisioningReady() ||
      !this.isOrderOsImageReady() ||
      this.isOrderPriceUnavailable() ||
      this.orderCartSubmitting() ||
      !this.isOrderGoodsReady()
    ) {
      return;
    }

    if (this.orderPlanFields()) {
      const state = this.orderPlanFieldsState();

      if (state?.valid) {
        this.submitOrderToCart({ ...state.requestedConfig });
      }

      return;
    }

    const cfg = this.orderRequestedConfig;

    if (cfg.service === 'custom') {
      const env: Record<string, string> = {};

      for (const field of this.orderCustomOrderFields) {
        const value = (this.orderCustomEnv[field.key] ?? '').trim();

        if (value || field.required) {
          env[field.key] = value;
        }
      }

      const requestedConfig: Record<string, unknown> = {
        service: 'custom',
        env,
      };

      this.attachOrderProvider(requestedConfig);

      if (this.orderGeographyFieldKey && this.orderProvisioningLocation?.trim()) {
        requestedConfig[this.orderGeographyFieldKey] = this.orderProvisioningLocation.trim();
      }

      if (this.orderProvisioningServerType?.trim()) {
        requestedConfig['serverType'] = this.orderProvisioningServerType.trim();
      }

      this.attachProvisioningOptionKey(requestedConfig);

      this.submitOrderToCart(requestedConfig);

      return;
    }

    if (cfg.service === 'none') {
      // Bare server: no product stack, so no stack-specific settings are sent.
      const requestedConfig: Record<string, unknown> = { service: 'none' };

      this.attachOrderProvider(requestedConfig);

      if (this.orderGeographyFieldKey && this.orderProvisioningLocation?.trim()) {
        requestedConfig[this.orderGeographyFieldKey] = this.orderProvisioningLocation.trim();
      }

      if (this.orderProvisioningServerType?.trim()) {
        requestedConfig['serverType'] = this.orderProvisioningServerType.trim();
      }

      this.attachProvisioningOptionKey(requestedConfig);

      this.submitOrderToCart(requestedConfig);

      return;
    }

    // Integrated stack: only the product fields the stack declares (order provisioning option) are sent.
    const reads = (field: string) => orderStackReadsField(cfg, field);
    const requestedConfig: Record<string, unknown> = { service: cfg.service };

    if (reads('authenticationMethod')) {
      requestedConfig['authenticationMethod'] = cfg.authenticationMethod;
    }

    if (reads('smtp')) {
      // The port comes from a number input (reported as a string).
      requestedConfig['smtp'] = { ...cfg.smtp, port: requiredNumberInput(cfg.smtp.port, 1025) };
    }

    this.attachOrderProvider(requestedConfig);

    if (reads('disableSignup')) {
      requestedConfig['disableSignup'] = cfg.disableSignup;
    }

    if (reads('staticApiKey') && cfg.authenticationMethod === 'api-key' && cfg.staticApiKey?.trim()) {
      requestedConfig['staticApiKey'] = cfg.staticApiKey.trim();
    }

    for (const [field, value] of Object.entries(buildOrderAuthProviderConfig(cfg))) {
      if (reads(field)) {
        requestedConfig[field] = value;
      }
    }

    if (reads('hetznerApiToken') && cfg.hetznerApiToken?.trim()) {
      requestedConfig['hetznerApiToken'] = cfg.hetznerApiToken.trim();
    }

    if (reads('digitaloceanApiToken') && cfg.digitaloceanApiToken?.trim()) {
      requestedConfig['digitaloceanApiToken'] = cfg.digitaloceanApiToken.trim();
    }

    if (this.orderGeographyFieldKey && this.orderProvisioningLocation?.trim()) {
      requestedConfig[this.orderGeographyFieldKey] = this.orderProvisioningLocation.trim();
    }

    if (this.orderProvisioningServerType?.trim()) {
      requestedConfig['serverType'] = this.orderProvisioningServerType.trim();
    }

    if (reads('git')) {
      const gitSetupMode = cfg.git?.setupMode ?? 'clone';
      const hasGitCloneFields =
        (cfg.git?.repositoryUrl?.trim() ?? '') !== '' ||
        (cfg.git?.username?.trim() ?? '') !== '' ||
        (cfg.git?.token?.trim() ?? '') !== '' ||
        (cfg.git?.password?.trim() ?? '') !== '' ||
        (cfg.git?.privateKey?.trim() ?? '') !== '' ||
        (cfg.git?.commitAuthorName?.trim() ?? '') !== '' ||
        (cfg.git?.commitAuthorEmail?.trim() ?? '') !== '';

      if (gitSetupMode === 'empty' || hasGitCloneFields) {
        requestedConfig['git'] = {
          setupMode: gitSetupMode,
          ...(gitSetupMode === 'clone'
            ? {
                repositoryUrl: (cfg.git?.repositoryUrl ?? '').trim() || undefined,
                username: (cfg.git?.username ?? '').trim() || undefined,
                token: (cfg.git?.token ?? '').trim() || undefined,
                password: (cfg.git?.password ?? '').trim() || undefined,
                privateKey: (cfg.git?.privateKey ?? '').trim() || undefined,
                commitAuthorName: (cfg.git?.commitAuthorName ?? '').trim() || undefined,
                commitAuthorEmail: (cfg.git?.commitAuthorEmail ?? '').trim() || undefined,
              }
            : {}),
        };
      }
    }

    this.attachProvisioningOptionKey(requestedConfig);

    this.submitOrderToCart(requestedConfig);
  }

  /**
   * The configured plan goes into the cart (a new line, or the edited line is replaced); kept secrets of an edited line
   * send the placeholder back. The modal closes and the cart sidebar opens once the line is saved.
   */
  private submitOrderToCart(requestedConfig: Record<string, unknown>): void {
    const addonIds = [...this.orderAddonIds];
    const addonConfigs = this.buildOrderAddonConfigs();
    const editingId = this.orderEditingCartItemId();

    // Contributed fields keep the placeholders of their stored secrets themselves.
    if (!this.orderPlanFields()) {
      restoreSecretPlaceholders(
        requestedConfig,
        [...this.orderKeptSecrets].filter((path) => !path.startsWith('addon:')),
      );
      attachOrderOsImage(requestedConfig, this.getCurrentOrderPlan(), this.orderEffectiveOsImage());
    }

    const dto: Omit<AddCartPlanItemDto, 'kind'> = {
      planId: this.orderPlanId.trim(),
      addonIds,
      addonConfigs: this.withKeptAddonSecrets(addonConfigs, addonIds),
      requestedConfig,
    };

    this.orderCartError.set(null);
    this.orderCartSubmitting.set(true);

    if (editingId) {
      this.cartFacade.updateItem(editingId, {
        addonIds: dto.addonIds,
        addonConfigs: dto.addonConfigs ?? {},
        requestedConfig: dto.requestedConfig,
      });
    } else {
      this.cartFacade.addPlan(dto);
    }
  }

  /** Add-on fields of an edited line left empty keep their stored (masked) value. */
  private withKeptAddonSecrets(
    addonConfigs: Record<string, Record<string, string>> | undefined,
    addonIds: string[],
  ): Record<string, Record<string, string>> | undefined {
    const result: Record<string, Record<string, string>> = { ...(addonConfigs ?? {}) };

    for (const path of this.orderKeptSecrets) {
      const match = /^addon:([^.]+)\.(.+)$/.exec(path);

      if (!match || !addonIds.includes(match[1])) {
        continue;
      }

      const [, addonId, key] = match;
      const current = result[addonId]?.[key] ?? '';

      if (!current.trim()) {
        result[addonId] = { ...(result[addonId] ?? {}), [key]: CART_SECRET_PLACEHOLDER };
      }
    }

    return Object.keys(result).length > 0 ? result : undefined;
  }

  /** The field keeps the stored secret of the edited cart line while it stays empty. */
  isKeptOrderSecret(path: string): boolean {
    return this.orderKeptSecrets.has(path);
  }

  /** Placeholder of a secret field: "Unchanged" while the stored value is kept, else the given one. */
  orderSecretPlaceholder(path: string, fallback: string | null = null): string | null {
    return this.orderKeptSecrets.has(path) ? this.unchangedSecretPlaceholder : fallback;
  }

  canModifyConfiguration(sub: SubscriptionResponse): boolean {
    if (sub.status !== 'active') {
      return false;
    }

    const provisioningStatus = this.provisioningStatusForSubscription(sub.id);

    // First-time cloud provisioning must finish successfully before mid-life config changes.
    if (provisioningStatus === 'pending' || provisioningStatus === 'failed') {
      return false;
    }

    return true;
  }

  openModifyConfigModal(sub: SubscriptionResponse): void {
    if (!this.canModifyConfiguration(sub)) {
      return;
    }

    this.resetConfigChangeState();
    this.subscriptionToModify = sub;
    this.configChangeFacade.reset();
    this.configChangeFacade.loadEligibility(sub.id);

    this.configChangeFacade
      .getEligibility$()
      .pipe(
        filter((eligibility): eligibility is ConfigChangeEligibility => eligibility !== null),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((eligibility) => {
        if (this.subscriptionToModify?.id !== sub.id) {
          return;
        }

        this.configChangeServerType = eligibility.currentServerType?.trim() ?? '';
        this.configChangeSelectedAddonIds = new Set(eligibility.activeAddonIds);
        this.loadConfigChangeAddons(sub.planId, eligibility.provider);
        this.loadConfigChangeServerTypes(
          sub.planId,
          eligibility,
          eligibility.provider,
          eligibility.region,
          eligibility.customerCloudAccountId,
        );
        this.cdr.detectChanges();
      });

    showBillingModal(this.modifyConfigModalOpen);
  }

  onModifyConfigModalHidden(): void {
    this.resetConfigChangeState();
    this.configChangeFacade.reset();
  }

  private resetConfigChangeState(): void {
    this.subscriptionToModify = null;
    this.configChangeServerType = '';
    this.configChangeServerTypeOptions = [];
    this.configChangeServerTypesLoading = false;
    this.configChangeAddons = [];
    this.configChangeAddonsLoading = false;
    this.configChangeSelectedAddonIds = new Set();
    this.configChangeAddonLocks = new Map();
    this.configChangeAddonConfigs = {};
    this.configChangeWizardStepIndex.set(0);
    this.configChangeComplete.set(false);
    this.configChangeServerTypesRequestId++;
    this.configChangeAddonsRequestId++;
  }

  getConfigChangePlan(): ServicePlanResponse | null {
    const planId = this.subscriptionToModify?.planId;

    return planId ? (this.servicePlans().find((plan) => plan.id === planId) ?? null) : null;
  }

  private loadConfigChangeAddons(planId: string, provider?: string | null): void {
    const requestId = ++this.configChangeAddonsRequestId;

    this.configChangeAddons = [];
    this.configChangeAddonsLoading = true;

    this.servicePlansService
      .getOrderAddons(planId, provider ?? undefined)
      .pipe(take(1))
      .subscribe({
        next: (addons) => {
          if (requestId !== this.configChangeAddonsRequestId) {
            return;
          }

          this.configChangeAddons = addons.map((addon) => ({
            ...addon,
            orderFields: addon.orderFields ?? [],
            compatibleProviders: addon.compatibleProviders ?? [],
          }));
          this.configChangeAddonsLoading = false;
          this.refreshConfigChangeAddonLocks();
          this.cdr.detectChanges();
        },
        error: () => {
          if (requestId !== this.configChangeAddonsRequestId) {
            return;
          }

          this.configChangeAddons = [];
          this.configChangeAddonsLoading = false;
          this.cdr.detectChanges();
        },
      });
  }

  private loadConfigChangeServerTypes(
    planId: string,
    { allowedServerTypes, allowsAnyServerType, currentServerType }: ConfigChangeEligibility,
    eligibilityProvider?: string | null,
    region?: string | null,
    customerCloudAccountId?: string | null,
  ): void {
    const requestId = ++this.configChangeServerTypesRequestId;

    this.configChangeServerTypeOptions = [];

    if (allowedServerTypes.length === 0 && !allowsAnyServerType) {
      this.configChangeServerTypesLoading = false;

      return;
    }

    this.configChangeServerTypesLoading = true;

    combineLatest([this.servicePlans$, this.serviceTypesFacade.getServiceTypes$()])
      .pipe(take(1))
      .subscribe(([plans, serviceTypes]) => {
        const plan = plans.find((entry) => entry.id === planId);
        const serviceType = serviceTypes?.find((entry) => entry.id === plan?.serviceTypeId);

        if (!serviceType) {
          this.configChangeServerTypesLoading = false;
          this.cdr.detectChanges();

          return;
        }

        const fromEligibility = eligibilityProvider?.trim() || null;
        const providerId =
          fromEligibility ||
          normalizeAllowedProviders(serviceType.allowedProviders)[0] ||
          serviceType.provider?.trim() ||
          null;

        if (!providerId) {
          this.configChangeServerTypesLoading = false;
          this.cdr.detectChanges();

          return;
        }

        this.serviceTypesService
          .getProviderServerTypes(providerId, serviceType.id, planId, region, customerCloudAccountId)
          .subscribe({
            next: (types) => {
              if (requestId !== this.configChangeServerTypesRequestId) {
                return;
              }

              this.configChangeServerTypeOptions = serverTypesForChange(
                selectableServerTypes(types, allowedServerTypes),
                allowsAnyServerType ? currentServerType : null,
              );
              this.configChangeServerTypesLoading = false;
              this.cdr.detectChanges();
            },
            error: () => {
              if (requestId !== this.configChangeServerTypesRequestId) {
                return;
              }

              this.configChangeServerTypeOptions = [];
              this.configChangeServerTypesLoading = false;
              this.cdr.detectChanges();
            },
          });
      });
  }

  configChangeHasServerTypeStep(): boolean {
    const eligibility = this.configChangeEligibility();
    const plan = this.getConfigChangePlan();

    if (!eligibility || !plan?.allowCustomerServerTypeSelection) {
      return false;
    }

    if (!eligibility.supportsServerTypeUpgrade && !eligibility.supportsServerTypeDowngrade) {
      return false;
    }

    return eligibility.allowedServerTypes.length > 0 || eligibility.allowsAnyServerType === true;
  }

  configChangeHasAddonsStep(): boolean {
    const eligibility = this.configChangeEligibility();

    if (!eligibility) {
      return false;
    }

    return eligibility.availableAddonIds.length > 0 || eligibility.activeAddonIds.length > 0;
  }

  getConfigChangeWizardSteps(): ConfigChangeWizardStep[] {
    const steps: ConfigChangeWizardStep[] = [];

    if (this.configChangeHasServerTypeStep()) {
      steps.push({
        id: 'serverType',
        label: $localize`:@@featureSubscriptions-configChangeStepServerType:Server type`,
      });
    }

    if (this.configChangeHasAddonsStep()) {
      steps.push({ id: 'addons', label: $localize`:@@featureSubscriptions-configChangeStepAddons:Add-ons` });
    }

    steps.push({ id: 'summary', label: $localize`:@@featureSubscriptions-configChangeStepSummary:Summary` });

    return steps;
  }

  getActiveConfigChangeStepId(): ConfigChangeWizardStepId {
    return this.getConfigChangeWizardSteps()[this.configChangeWizardStepIndex()]?.id ?? 'summary';
  }

  isConfigChangeStepActive(stepIndex: number): boolean {
    return !this.configChangeComplete() && stepIndex === this.configChangeWizardStepIndex();
  }

  isConfigChangeStepComplete(stepIndex: number): boolean {
    return this.configChangeComplete() || stepIndex < this.configChangeWizardStepIndex();
  }

  showConfigChangeBackButton(): boolean {
    return !this.configChangeComplete() && this.configChangeWizardStepIndex() > 0;
  }

  showConfigChangeNextButton(): boolean {
    return !this.configChangeComplete() && this.getActiveConfigChangeStepId() !== 'summary';
  }

  showConfigChangeSubmitButton(): boolean {
    return !this.configChangeComplete() && this.getActiveConfigChangeStepId() === 'summary';
  }

  canAdvanceConfigChangeStep(): boolean {
    switch (this.getActiveConfigChangeStepId()) {
      case 'serverType':
        return !this.configChangeServerTypesLoading;
      case 'addons':
        return !this.configChangeAddonsLoading && this.areConfigChangeAddonConfigsReady();
      default:
        return false;
    }
  }

  goConfigChangeNext(): void {
    if (!this.canAdvanceConfigChangeStep()) {
      return;
    }

    const maxIndex = this.getConfigChangeWizardSteps().length - 1;

    if (this.configChangeWizardStepIndex() < maxIndex) {
      this.configChangeWizardStepIndex.update((index) => index + 1);
      this.scrollModifyConfigModalToTop();

      if (this.getActiveConfigChangeStepId() === 'summary') {
        this.syncConfigChangePreview();
      }
    }
  }

  goConfigChangeBack(): void {
    if (this.configChangeWizardStepIndex() > 0) {
      this.configChangeWizardStepIndex.update((index) => index - 1);
      this.scrollModifyConfigModalToTop();
    }
  }

  configChangeServerTypeOptionLabel(serverType: ServerType): string {
    return this.formatCustomerServerTypeOptionLabel(serverType, this.getConfigChangePlan());
  }

  configChangeCurrentServerTypeLabel(): string {
    const current = this.configChangeEligibility()?.currentServerType?.trim();

    if (!current) {
      return '-';
    }

    const match = this.configChangeServerTypeOptions.find((option) => option.id === current);

    return match ? this.configChangeServerTypeOptionLabel(match) : current;
  }

  onConfigChangeServerTypeChange(): void {
    this.syncConfigChangePreview();
  }

  /** Addons the plan offers that are either active on the subscription or still available. */
  configChangeAddonOptions(): PlanAddonOptionDto[] {
    const eligibility = this.configChangeEligibility();

    if (!eligibility) {
      return [];
    }

    const selectable = new Set([...eligibility.activeAddonIds, ...eligibility.availableAddonIds]);

    // Options only orderable as children appear once something selected them (or they are active).
    return this.configChangeAddons.filter(
      (addon) =>
        selectable.has(addon.id) &&
        (addon.onlyAsChild !== true ||
          this.configChangeSelectedAddonIds.has(addon.id) ||
          eligibility.activeAddonIds.includes(addon.id)),
    );
  }

  /** Stays required by the plan, the provisioning option or another selected addon: cannot be unticked. */
  isConfigChangeAddonLocked(addonId: string): boolean {
    return this.configChangeAddonLocks.has(addonId);
  }

  /** Locked because the plan makes it mandatory (the plan hint applies). */
  isConfigChangeAddonPlanLocked(addonId: string): boolean {
    return this.configChangeAddonLocks.get(addonId)?.some((requirement) => requirement.kind === 'plan') === true;
  }

  /** "Required by ..." for addons locked by a parent addon or the setup option (null for plan-mandatory ones). */
  configChangeAddonLockHint(addonId: string): string | null {
    return orderAddonLockHint(this.configChangeAddonLocks.get(addonId), this.configChangeAddons);
  }

  private refreshConfigChangeAddonLocks(): void {
    this.configChangeAddonLocks = configChangeAddonLocks(
      this.configChangeSelectedAddonIds,
      this.configChangeAddons,
      this.configChangeEligibility()?.provisioningChildAddons,
      this.configChangeEligibility()?.lockedAddons,
    );
  }

  isConfigChangeAddonActive(addonId: string): boolean {
    return this.configChangeEligibility()?.activeAddonIds.includes(addonId) === true;
  }

  isConfigChangeAddonSelected(addonId: string): boolean {
    return this.configChangeSelectedAddonIds.has(addonId);
  }

  isConfigChangeAddonAdded(addonId: string): boolean {
    return this.isConfigChangeAddonSelected(addonId) && !this.isConfigChangeAddonActive(addonId);
  }

  isConfigChangeAddonRemoved(addonId: string): boolean {
    return this.isConfigChangeAddonActive(addonId) && !this.isConfigChangeAddonSelected(addonId);
  }

  /**
   * Ticking an addon also selects its mandatory children (and pre-selects its optional children) the subscription can
   * add; unticking a parent also unticks its mandatory children unless something else still requires them.
   */
  toggleConfigChangeAddon(addonId: string, checked: boolean): void {
    if (!checked && this.isConfigChangeAddonLocked(addonId)) {
      return;
    }

    const eligibility = this.configChangeEligibility();

    if (checked) {
      const selectable = new Set([...(eligibility?.activeAddonIds ?? []), ...(eligibility?.availableAddonIds ?? [])]);

      this.configChangeSelectedAddonIds = addConfigChangeAddon(
        this.configChangeSelectedAddonIds,
        addonId,
        this.configChangeAddons,
        selectable,
      );
    } else {
      this.configChangeSelectedAddonIds = removeConfigChangeAddon(
        this.configChangeSelectedAddonIds,
        addonId,
        this.configChangeAddons,
        eligibility?.provisioningChildAddons,
      );
    }

    // Order fields only for newly added addons: kept while selected, empty for new ones, dropped when unticked.
    this.configChangeAddonConfigs = syncOrderAddonConfigs(
      [...this.configChangeSelectedAddonIds].filter((id) => !this.isConfigChangeAddonActive(id)),
      this.configChangeAddons,
      this.configChangeAddonConfigs,
    );
    this.refreshConfigChangeAddonLocks();
    this.syncConfigChangePreview();
  }

  showConfigChangeAddonFields(addon: PlanAddonOptionDto): boolean {
    return this.isConfigChangeAddonAdded(addon.id) && (addon.orderFields?.length ?? 0) > 0;
  }

  setConfigChangeAddonConfigValue(addonId: string, key: string, value: string): void {
    this.configChangeAddonConfigs = {
      ...this.configChangeAddonConfigs,
      [addonId]: {
        ...(this.configChangeAddonConfigs[addonId] ?? {}),
        [key]: value,
      },
    };
  }

  getConfigChangeAddonConfigValue(addonId: string, key: string): string {
    return this.configChangeAddonConfigs[addonId]?.[key] ?? '';
  }

  private areConfigChangeAddonConfigsReady(): boolean {
    for (const addon of this.configChangeAddonOptions()) {
      if (!this.isConfigChangeAddonAdded(addon.id)) {
        continue;
      }

      for (const field of addon.orderFields ?? []) {
        if (field.required && !(this.configChangeAddonConfigs[addon.id]?.[field.key] ?? '').trim()) {
          return false;
        }
      }
    }

    return true;
  }

  configChangeAddedAddons(): PlanAddonOptionDto[] {
    return this.configChangeAddonOptions().filter((addon) => this.isConfigChangeAddonAdded(addon.id));
  }

  configChangeRemovedAddons(): PlanAddonOptionDto[] {
    return this.configChangeAddonOptions().filter((addon) => this.isConfigChangeAddonRemoved(addon.id));
  }

  private buildConfigChangeRequest(): ConfigChangeRequest {
    const request: ConfigChangeRequest = {};
    const eligibility = this.configChangeEligibility();
    const targetServerType = this.configChangeServerType.trim();

    if (
      this.configChangeHasServerTypeStep() &&
      targetServerType &&
      targetServerType !== (eligibility?.currentServerType?.trim() ?? '')
    ) {
      request.serverType = targetServerType;
    }

    const addAddonIds = this.configChangeAddedAddons().map((addon) => addon.id);
    const removeAddonIds = this.configChangeRemovedAddons().map((addon) => addon.id);

    if (addAddonIds.length > 0) {
      request.addAddonIds = addAddonIds;

      const addonConfigs: Record<string, Record<string, string>> = {};

      for (const addon of this.configChangeAddedAddons()) {
        const values: Record<string, string> = {};

        for (const field of addon.orderFields ?? []) {
          const value = (this.configChangeAddonConfigs[addon.id]?.[field.key] ?? '').trim();

          if (value || field.required) {
            values[field.key] = value;
          }
        }

        if (Object.keys(values).length > 0) {
          addonConfigs[addon.id] = values;
        }
      }

      if (Object.keys(addonConfigs).length > 0) {
        request.addonConfigs = addonConfigs;
      }
    }

    if (removeAddonIds.length > 0) {
      request.removeAddonIds = removeAddonIds;
    }

    return request;
  }

  hasConfigChanges(): boolean {
    const request = this.buildConfigChangeRequest();

    return Boolean(request.serverType || request.addAddonIds?.length || request.removeAddonIds?.length);
  }

  private syncConfigChangePreview(): void {
    const subscriptionId = this.subscriptionToModify?.id;

    if (!subscriptionId || !this.hasConfigChanges()) {
      this.configChangeFacade.clearPreview();

      return;
    }

    this.configChangeFacade.preview(subscriptionId, this.buildConfigChangeRequest());
  }

  canSubmitConfigChange(): boolean {
    const eligibility = this.configChangeEligibility();

    return (
      eligibility?.canRequestChange === true &&
      this.hasConfigChanges() &&
      this.areConfigChangeAddonConfigsReady() &&
      !this.configChangeSubmitting()
    );
  }

  onSubmitConfigChange(): void {
    const subscriptionId = this.subscriptionToModify?.id;

    if (!subscriptionId || !this.canSubmitConfigChange()) {
      return;
    }

    this.configChangeFacade.submit(subscriptionId, this.buildConfigChangeRequest());
  }

  formatConfigChangeAmount(amount: number | null | undefined, currency?: string | null): string {
    if (amount == null || !Number.isFinite(amount)) {
      return '-';
    }

    const code = currency?.trim().toUpperCase() ?? '';

    // DB-03: one money format in the app locale (not the browser locale); unknown codes → billing currency.
    return formatBillingMoney(amount, /^[A-Z]{3}$/.test(code) ? code : undefined);
  }

  formatConfigChangeEffectiveAt(value: string | null | undefined): string {
    if (!value) {
      return '-';
    }

    return formatBillingDateTime(value, '-');
  }

  /**
   * Maps stable backend codes to generic customer-facing messages.
   * Raw API messages are never surfaced; unknown codes fall back to a generic hint.
   */
  configChangeErrorMessage(code: ConfigChangeErrorCode | null | undefined): string {
    switch (code) {
      case 'CONFIG_CHANGE_NOT_ELIGIBLE':
        return $localize`:@@featureSubscriptions-configChangeErrorNotEligible:This subscription cannot be reconfigured right now. Please try again once any pending change has finished.`;
      case 'CONFIG_CHANGE_NOOP':
        return $localize`:@@featureSubscriptions-configChangeErrorNoop:Select at least one change before continuing.`;
      case 'CONFIG_CHANGE_SERVER_TYPE_UNSUPPORTED':
        return $localize`:@@featureSubscriptions-configChangeErrorServerTypeUnsupported:This server type change is not supported for your service.`;
      case 'CONFIG_CHANGE_SERVER_TYPE_LATERAL_UNSUPPORTED':
        return $localize`:@@featureSubscriptions-configChangeErrorServerTypeLateral:The selected server type costs the same as your current one. Choose a larger or a smaller server type.`;
      case 'CONFIG_CHANGE_ADDON_INVALID':
        return $localize`:@@featureSubscriptions-configChangeErrorAddonInvalid:One of the selected add-ons is not available for this subscription.`;
      case 'CONFIG_CHANGE_ADDON_REQUIRED':
        return $localize`:@@featureSubscriptions-configChangeErrorAddonRequired:An add-on you want to remove is still required by your plan, your setup option or another add-on.`;
      case 'CONFIG_CHANGE_ADDON_CONFIG_IMMUTABLE':
        return $localize`:@@featureSubscriptions-configChangeErrorAddonConfigImmutable:The configuration of an add-on that is already active cannot be changed here.`;
      case 'CONFIG_CHANGE_FAILED':
        return $localize`:@@featureSubscriptions-configChangeErrorFailed:The configuration change could not be applied. Please try again later.`;
      case 'ADDON_GUARD_REFUSED':
        return $localize`:@@featureSubscriptions-configChangeErrorAddonGuardRefused:One of the selected add-ons cannot be added or removed right now, for example because it needs another add-on or is still in use.`;
      default:
        return $localize`:@@featureSubscriptions-configChangeErrorGeneric:The configuration change could not be processed. Please try again.`;
    }
  }

  configChangeEligibilityMessage(): string | null {
    if (this.configChangeEligibilityError()) {
      return this.configChangeErrorMessage(null);
    }

    const eligibility = this.configChangeEligibility();

    if (!eligibility || eligibility.canRequestChange) {
      return null;
    }

    return this.configChangeErrorMessage(eligibility.reasonCode ?? 'CONFIG_CHANGE_NOT_ELIGIBLE');
  }

  openCancelConfirm(sub: SubscriptionResponse): void {
    this.subscriptionToCancel = sub;
    showBillingModal(this.cancelSubscriptionModalOpen);
  }

  confirmCancelSubscription(): void {
    if (!this.subscriptionToCancel) return;

    this.subscriptionsFacade.cancelSubscription(this.subscriptionToCancel.id);
  }

  openWithdrawConfirm(sub: SubscriptionResponse): void {
    this.subscriptionToWithdraw = sub;
    showBillingModal(this.withdrawSubscriptionModalOpen);
  }

  confirmWithdrawSubscription(): void {
    if (!this.subscriptionToWithdraw) return;

    this.subscriptionsFacade.withdrawSubscription(this.subscriptionToWithdraw.id);
  }

  openResumeConfirm(sub: SubscriptionResponse): void {
    this.subscriptionToResume = sub;
    showBillingModal(this.resumeConfirmModalOpen);
  }

  confirmResume(): void {
    if (!this.subscriptionToResume) return;

    this.subscriptionsFacade.resumeSubscription(this.subscriptionToResume.id);
  }

  retryBackorder(bo: BackorderResponse): void {
    this.backordersFacade.retryBackorder(bo.id);
  }

  openCancelBackorderConfirm(bo: BackorderResponse): void {
    this.backorderToCancel = bo;
    showBillingModal(this.cancelBackorderModalOpen);
  }

  confirmCancelBackorder(): void {
    if (!this.backorderToCancel) return;

    this.backordersFacade.cancelBackorder(this.backorderToCancel.id);
  }

  /** Plus in the registry: the profile modal steps aside for the create dialog and comes back when it closes. */
  openReferenceCreate(): void {
    swapToOverlayBillingModal({
      underlyingOpen: this.editProfileModalOpen,
      overlayOpen: this.referenceCreateOpen,
      swapState: this.referenceDialogSwap,
    });
  }

  /** A registry row: same swap for the details dialog (documents, invoice recipient). */
  openReferenceDetails(item: CustomerReferenceItem): void {
    this.referenceDetailsItem.set(item);
    swapToOverlayBillingModal({
      underlyingOpen: this.editProfileModalOpen,
      overlayOpen: this.referenceDetailsOpen,
      swapState: this.referenceDialogSwap,
    });
  }

  onReferenceDialogClosed(): void {
    restoreUnderlyingBillingModal({ underlyingOpen: this.editProfileModalOpen, swapState: this.referenceDialogSwap });
  }

  openEditProfileModal(): void {
    showBillingModal(this.editProfileModalOpen);

    // Wait for a completed load: deep links (`?profile=true`) open the modal before ngOnInit dispatched the first
    // load, when the store still holds its initial empty state (loading false, profile null). Saving that empty
    // form would overwrite the stored profile with blanks.
    combineLatest([
      this.customerProfileFacade.getCustomerProfile$(),
      this.customerProfileFacade.getCustomerProfileLoading$(),
      this.customerProfileFacade.getCustomerProfileLoaded$(),
    ])
      .pipe(
        tap(([, loading, loaded]) => {
          if (!loaded && !loading) {
            this.customerProfileFacade.loadCustomerProfile();
          }
        }),
        filter(([, loading, loaded]) => loaded && !loading),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([profile]) => {
        this.profileForm = {
          firstName: profile?.firstName ?? undefined,
          lastName: profile?.lastName ?? undefined,
          company: profile?.company ?? undefined,
          customerType: profile?.customerType ?? 'consumer',
          vatId: profile?.vatId ?? undefined,
          addressLine1: profile?.addressLine1 ?? undefined,
          addressLine2: profile?.addressLine2 ?? undefined,
          postalCode: profile?.postalCode ?? undefined,
          city: profile?.city ?? undefined,
          state: profile?.state ?? undefined,
          country: profile?.country?.trim() || DEFAULT_BILLING_COUNTRY_CODE,
          email: profile?.email ?? undefined,
          phone: profile?.phone ?? undefined,
          buyerReference: profile?.buyerReference ?? '',
          einvoiceEndpoint: profile?.einvoiceEndpoint ?? '',
          standingOrderReference: profile?.standingOrderReference ?? '',
          orderReferenceRequired: profile?.orderReferenceRequired ?? false,
          preferredDeliveryChannel: profile?.preferredDeliveryChannel ?? 'email',
          language: profile ? (profile.language ?? null) : consoleOutputLanguage(),
        };
        this.profileRouting = toNotificationRoutingForm(profile?.notificationRouting);
        this.profilePostalAvailable = profile?.postalDeliveryAvailable === true;
        this.profileCurrency = profile?.effectiveCurrency || DEFAULT_BILLING_CURRENCY;
        this.profileCurrencyInitial = this.profileCurrency;
        this.profileCurrencyChangeable = profile?.currencyChangeable !== false;
        this.profileCurrencyBlockers = profile?.currencyBlockers ?? [];
        this.cdr.markForCheck();
      });
  }

  /** The e-invoice address is empty or valid (an invalid one blocks saving, so its card opens). */
  einvoiceEndpointValid(endpoint: string | null | undefined): boolean {
    return isEinvoiceEndpointValid(endpoint);
  }

  onSubmitProfile(): void {
    if (!isEinvoiceEndpointValid(this.profileForm.einvoiceEndpoint)) return;

    // The e-invoice format stays an admin setting; customers maintain their reference and address.
    // The billing currency is only sent when it was changed (and may change: nothing open).
    const currencyChanged = this.profileCurrencyChangeable && this.profileCurrency !== this.profileCurrencyInitial;
    const profile = withOptionalCountry({
      ...this.profileForm,
      ...einvoiceSettingsPayload(this.profileForm),
      standingOrderReference: this.profileForm.standingOrderReference?.trim() || null,
      orderReferenceRequired: this.profileForm.orderReferenceRequired === true,
      notificationRouting: fromNotificationRoutingForm(this.profileRouting),
    });

    if (currencyChanged) {
      this.customerProfileFacade.updateCustomerProfile(profile, this.profileCurrency);
    } else {
      this.customerProfileFacade.updateCustomerProfile(profile);
    }
  }

  onSetupAutoBilling(): void {
    this.autoBillingSetupFeedback = null;
    this.customerProfileFacade.setupAutoBilling();
  }

  onEnableAutoBilling(): void {
    this.customerProfileFacade.enableAutoBilling();
  }

  onDisableAutoBilling(): void {
    this.customerProfileFacade.disableAutoBilling();
  }

  private startAutoBillingConfirmationPoll(): void {
    this.customerProfileFacade.loadCustomerProfile();

    interval(3000)
      .pipe(
        take(20),
        filter(() => this.autoBillingSetupFeedback === 'waiting'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.customerProfileFacade.loadCustomerProfile();
      });

    this.customerProfile$
      .pipe(
        filter((profile) => Boolean(profile?.hasPaymentMethodOnFile)),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (this.autoBillingSetupFeedback === 'waiting') {
          this.autoBillingSetupFeedback = 'confirmed';
          this.cdr.detectChanges();
        }
      });
  }

  private registerModalCloseWatchers(): void {
    toObservable(this.orderPlanModalOpen)
      .pipe(
        pairwise(),
        filter(([wasOpen, isOpen]) => wasOpen && !isOpen),
        // Swapped away for the delivery address manager: keep the wizard state.
        filter(() => !this.orderModalSwap.suspended),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.onOrderPlanModalHidden());

    toObservable(this.modifyConfigModalOpen)
      .pipe(
        pairwise(),
        filter(([wasOpen, isOpen]) => wasOpen && !isOpen),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.onModifyConfigModalHidden());

    // "Add to cart" / "Update cart item": close the wizard and show the cart, or keep it open with the error.
    merge(
      this.cartFacade.addItemResult$,
      this.cartFacade.updateItemResult$.pipe(filter(({ id }) => id === this.orderEditingCartItemId())),
    )
      .pipe(
        filter(() => this.orderCartSubmitting()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {
        this.orderCartSubmitting.set(false);

        if (error) {
          this.orderCartError.set(error);
          this.cdr.markForCheck();

          return;
        }

        this.orderAddedToCart = true;
        this.orderPlanModalOpen.set(false);
        this.cartFacade.open();
        this.cdr.markForCheck();
      });
    this.configChangeSubmitting$
      .pipe(
        pairwise(),
        filter(([wasSubmitting, submitting]) => wasSubmitting && !submitting),
        withLatestFrom(this.configChangeFacade.getSubmitError$()),
        filter(([, error]) => !error),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.configChangeComplete.set(true);
        this.paging.reload();
        this.cdr.detectChanges();
      });
    watchBillingMutationModalClose({
      loading$: this.customerProfileUpdating$,
      error$: this.customerProfileError$,
      open: this.editProfileModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => this.notify.success($localize`:@@featureSubscriptions-profileSavedToast:Billing profile saved.`),
    });

    // The confirm dialogs below show no inline error: failures are error toasts (the dialog stays open), load
    // errors stay in the page-top alerts.
    for (const [loading$, error$] of [
      [this.subscriptionsCanceling$, this.subscriptionsMutationError$],
      [this.subscriptionsWithdrawing$, this.subscriptionsMutationError$],
      [this.subscriptionsResuming$, this.subscriptionsMutationError$],
      [this.backordersCanceling$, this.backordersMutationError$],
      [this.backordersFacade.getBackordersRetrying$(), this.backordersMutationError$],
      [this.articleOrdersCanceling$, this.articleOrdersMutationError$],
      [this.articleOrdersWithdrawing$, this.articleOrdersMutationError$],
    ] as const) {
      watchMutationFeedback({ loading$, error$, notify: this.notify, destroyRef: this.destroyRef });
    }

    watchBillingMutationModalClose({
      loading$: this.subscriptionsCanceling$,
      error$: this.subscriptionsMutationError$,
      open: this.cancelSubscriptionModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.subscriptionToCancel = null;
        this.notify.success($localize`:@@featureSubscriptions-canceledToast:Subscription canceled.`);
      },
    });
    watchBillingMutationModalClose({
      loading$: this.subscriptionsWithdrawing$,
      error$: this.subscriptionsMutationError$,
      open: this.withdrawSubscriptionModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.subscriptionToWithdraw = null;
        this.notify.success($localize`:@@featureSubscriptions-withdrawnToast:Subscription withdrawn.`);
      },
    });
    watchBillingMutationModalClose({
      loading$: this.subscriptionsResuming$,
      error$: this.subscriptionsMutationError$,
      open: this.resumeConfirmModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.subscriptionToResume = null;
        this.notify.success($localize`:@@featureSubscriptions-resumedToast:Subscription resumed.`);
      },
    });
    watchBillingMutationModalClose({
      loading$: this.backordersCanceling$,
      error$: this.backordersMutationError$,
      open: this.cancelBackorderModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.backorderToCancel = null;
        this.notify.success($localize`:@@featureSubscriptions-backorderCanceledToast:Backorder canceled.`);
      },
    });
    watchBillingMutationModalClose({
      loading$: this.articleOrdersCanceling$,
      error$: this.articleOrdersMutationError$,
      open: this.cancelArticleOrderModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.articleOrderToCancel = null;
        this.notify.success($localize`:@@featureSubscriptions-articleOrderCanceledToast:Order canceled.`);

        // A cancelled backorder leaves the Backorders tab (the Article orders tab updates the row in place).
        if (this.mobilePanel() === 'backorders') this.loadArticleBackorders();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.articleOrdersWithdrawing$,
      error$: this.articleOrdersMutationError$,
      open: this.withdrawArticleOrderModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.articleOrderToWithdraw = null;

        // A withdrawn backorder leaves the Backorders tab (the Article orders tab updates the row in place).
        if (this.mobilePanel() === 'backorders') this.loadArticleBackorders();
      },
    });
    this.shopFacade.orderWithdrawn$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((response) => {
      this.notify.success(formatArticleOrderWithdrawalResult(response));
    });
  }

  resetOrderRequestedConfig(): void {
    this.orderOsImageCatalog = [];
    this.orderOsImageCatalogLoading = false;
    this.orderOsImage = '';
    this.orderOsImageCatalogKey = '';
    this.orderOsImageRequestId++;
    this.orderGeographyFieldKey = null;
    this.orderLocationOptions = [];
    this.orderProvisioningLocation = '';
    this.orderProvisioningProvider = '';
    this.orderCustomOrderFields = [];
    this.orderCustomEnv = {};
    this.orderProvisioningOptions = [];
    this.orderProvisioningOptionKey = '';
    this.orderProvisioningOptionsLoading = false;
    this.orderProvisioningOptionsError = false;
    this.orderCustomOrderFieldsLoading = false;
    this.orderCustomOrderFieldsError = false;
    this.orderProvisioningRequestId++;
    this.orderCustomFieldsRequestId++;
    this.authMethod.set('users');
    this.orderRequestedConfig = {
      service: LEGACY_DEFAULT_INTEGRATED_STACK_KEY,
      productConfigFields: [],
      authenticationMethods: [],
      authenticationMethod: 'users',
      staticApiKey: '',
      disableSignup: false,
      smtp: {
        host: 'mailhog',
        port: 1025,
        user: '',
        password: '',
        from: 'noreply@localhost',
      },
      oidc: createDefaultOidcOrderConfig(),
      saml: createDefaultSamlOrderConfig(),
      hetznerApiToken: '',
      digitaloceanApiToken: '',
      git: {
        setupMode: 'clone',
        repositoryUrl: '',
        username: '',
        token: '',
        password: '',
        privateKey: '',
        commitAuthorName: '',
        commitAuthorEmail: '',
      },
    };
  }
}

/** Plans without an allow-list: only types with the processor of the server run its installed system. */
function serverTypesForChange(types: ServerType[], currentServerType: string | null | undefined): ServerType[] {
  const architecture = types.find((type) => type.id === currentServerType)?.architecture;

  return architecture ? types.filter((type) => !type.architecture || type.architecture === architecture) : types;
}
