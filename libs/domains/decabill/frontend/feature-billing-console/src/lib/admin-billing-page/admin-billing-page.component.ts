import { CommonModule, DatePipe } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  LOCALE_ID,
  OnInit,
  signal,
  untracked,
  ViewChild,
  WritableSignal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  AdminBillingFacade,
  AdminBillingService,
  AdminInvoiceManagerFacade,
  AdminSupplierInvoiceManagerFacade,
  AdminSupplierInvoicesService,
  AdminSupplierProfilesService,
  BillingCapabilitiesFacade,
  computeLineTotalsFromRate,
  fillPeriodSeriesPoints,
  rateForTaxCategory,
  type AdminInvoiceListItem,
  type AdminSupplierInvoiceListItem,
  type AdminSupplierProfileListItem,
  type BillingAuditLogResponse,
  type InventoryArticle,
  type InvoiceSettlementResponse,
  type BillingStatisticsSeriesPoint,
  type BillingDunningLevelBucket,
  type BillingDunningStatisticsSeriesPoint,
  type ManualInvoiceDetailResponse,
  type ManualInvoiceLineItemDto,
  type SubscriptionResponse,
  type SupplierInvoiceDetailResponse,
  type SupplierInvoiceLineItemDto,
  type TaxPreviewRates,
  type DocumentTerms,
  type CustomerReferences,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade, type UserResponseDto } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcListToolbarComponent,
  fpcListQueryState,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueListComponent,
  FpcLaneHeaderComponent,
  FpcItemCardComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  fpcRunBulk,
  FpcTableCellDirective,
  type FpcKeyValueItem,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcSummaryCardValueDirective,
  FpcTabComponent,
  FpcTabGroupComponent,
  FPC_CHART_AREA_FILL,
  FPC_CHART_LINE_STROKE,
  FPC_CHART_GRID,
  FPC_CHART_SLICE_LABELS,
  FPC_CHART_SLICE_TOOLTIP,
  fpcChart,
  fpcChartCategorical,
  fpcChartValueAxis,
  FPC_CHART_LEGEND_SCROLL,
  fpcChartColor,
  type FpcBadgeTone,
  FpcBoardLaneComponent,
  FpcSectionRowComponent,
  FpcSectionColumnComponent,
  FpcDatePipe,
  FpcMoneyPipe,
} from '@forepath/shared/frontend/ui-components';
import type {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexLegend,
  ApexNonAxisChartSeries,
  ApexStroke,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
} from 'ng-apexcharts';
import { NgApexchartsModule } from 'ng-apexcharts';
import { filter, finalize, firstValueFrom, Observable, pairwise, Subscription } from 'rxjs';

import { BillingAdminSubscriptionSelectComponent } from '../billing-admin-subscription-select/billing-admin-subscription-select.component';
import { BillingAdminSupplierContractSelectComponent } from '../billing-admin-supplier-contract-select/billing-admin-supplier-contract-select.component';
import { BillingAdminSupplierSelectComponent } from '../billing-admin-supplier-select/billing-admin-supplier-select.component';
import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';
import { BILLING_CHART_RESPONSIVE, billingChartTimeAxis } from '../billing-chart';
import { formatBillingDate, formatBillingDateRange, formatBillingMoney } from '../billing-format';
import { hideBillingModal, showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import {
  getInvoiceSettlementSourceLabel,
  getInvoiceSettlementTypeLabel,
  getInvoiceStatusBadgeTone,
  getInvoiceStatusLabel,
  getUnavailableLabel,
  isBalanceIncreasingSettlement,
} from '../billing-status-labels';
import { CostCenterSelectComponent } from '../cost-centers/cost-center-select/cost-center-select.component';
import { CustomerReferencesFieldsComponent } from '../customer-references/customer-references-fields/customer-references-fields.component';
import { CustomerReferencesSummaryComponent } from '../customer-references/customer-references-summary/customer-references-summary.component';
import {
  customerReferencesFormToInput,
  customerReferencesToForm,
  emptyCustomerReferencesForm,
  hasCustomerReferences,
  isCustomerReferencesFormValid,
} from '../customer-references/customer-references.util';
import { SupplierOrderReferencesFieldsComponent } from '../customer-references/supplier-order-references-fields/supplier-order-references-fields.component';
import { SupplierSupportingDocumentsComponent } from '../customer-references/supplier-supporting-documents/supplier-supporting-documents.component';
import {
  DeliveryChoiceComponent,
  type DeliveryChoice,
} from '../document-delivery/delivery-choice/delivery-choice.component';
import { DocumentNoteFieldComponent } from '../document-note/document-note-field/document-note-field.component';
import { DocumentNoteSummaryComponent } from '../document-note/document-note-summary/document-note-summary.component';
import { documentNoteToInput } from '../document-note/document-note.util';
import { DocumentTermsFieldsComponent } from '../document-terms/document-terms-fields/document-terms-fields.component';
import { DocumentTermsSummaryComponent } from '../document-terms/document-terms-summary/document-terms-summary.component';
import {
  documentTermsFormToInput,
  emptyDocumentTermsForm,
  isDocumentTermsFormValid,
  type DocumentTermsFormModel,
} from '../document-terms/document-terms.util';
import { AdminInvoiceDunningModalComponent } from '../dunning/admin-invoice-dunning-modal/admin-invoice-dunning-modal.component';
import { DunningBadgesComponent } from '../dunning/dunning-badges/dunning-badges.component';
import { InventoryArticleSelectComponent } from '../inventory/inventory-article-select/inventory-article-select.component';
import {
  applyInventoryArticlePrefill,
  hasValidInventoryPosition,
  inventoryPositionPayload,
  type InvoicePositionType,
} from '../inventory-line-prefill.util';
import {
  getCustomerLabel,
  getCustomerSecondaryLabel,
  getUnnumberedInvoiceLabel,
  type CustomerLabelSource,
} from '../named-label.util';
import { PricingTotalsSummaryComponent } from '../pricing-totals-summary/pricing-totals-summary.component';
import {
  aggregatePricingTotalsSummaries,
  buildPricingTotalsSummary,
  type PricingTotalsSummary,
} from '../pricing-totals-summary/pricing-totals.util';
import {
  dbBulkSummary,
  dbCopyIdItem,
  DB_DL_EDIT,
  DB_DL_ISSUE,
  DB_DL_DELETE,
  DB_DL_PREVIEW,
  DB_DL_MARK_PAID,
  DB_DL_MARK_UNPAID,
  DB_DL_WRITE_OFF,
  DB_DL_REFUND,
  DB_DL_BOOKINGS,
  DB_DL_EINVOICE_XML,
  DB_DL_DOWNLOAD_PDF,
  DB_DL_VOID_PDF,
  DB_DL_EFFORT_REPORT,
  DB_DL_VOID,
  DB_DL_HISTORY,
  DB_DL_ARCHIVE,
  DB_DL_DOWNLOAD,
} from '../shared/data-list';
import { billingDownloadErrorMessage } from '../shared/download-error';
import { EmptyChartComponent } from '../shared/empty-chart/empty-chart.component';
import { FxNoticeComponent } from '../shared/fx-notice/fx-notice.component';
import { largestUnconvertedPerCurrency } from '../shared/fx-unconverted.util';
import { invoiceSummaryItems, invoiceTaxItems } from '../shared/invoice-totals';
import { watchMutationFeedback } from '../shared/mutation-feedback';
import { dbServerPaging } from '../shared/server-paging';
import { invoiceState } from '../shared/table-states';
import { ThemeService } from '../theme.service';
import { VehicleLabelComponent } from '../vehicle-select/vehicle-select.component';
import { VehicleSelectComponent } from '../vehicles/vehicle-select/vehicle-select.component';

const FILTERS_STORAGE_KEY = 'billing-console-admin-billing-filters';

interface AdminBillingFiltersStorage {
  fromDate: string;
  toDate: string;
  groupBy: 'day' | 'month';
  userId: string | null;
  supplierId: string | null;
  filtersCollapsed: boolean;
}

interface InvoiceFormLineItem extends ManualInvoiceLineItemDto {
  taxCategory: 'standard' | 'reduced' | 'custom';
  taxRate?: number;
  /** `article`: issuing the invoice raises an inventory withdrawal request for the quantity. */
  positionType: InvoicePositionType;
}

interface SupplierInvoiceFormLineItem extends SupplierInvoiceLineItemDto {
  taxCategory: 'standard' | 'reduced' | 'custom';
  taxRate?: number;
  /** UI only: the expandable "Accounting" row of the line is open. */
  accountingOpen?: boolean;
}

type AdminInvoiceAction =
  | 'void'
  | 'markPaid'
  | 'markUnpaid'
  | 'writeOff'
  | 'refund'
  | 'send'
  | 'sendCreditNote'
  | 'markSent'
  | 'markCreditNoteSent';

interface InvoicePreviewLineItem {
  description: string;
  quantity: number;
  unitPriceNet: number;
  lineNet: number;
  lineTax: number;
  taxRate: number;
  lineGross: number;
  /** Supplier invoices: vehicle the cost belongs to. */
  vehicleId?: string | null;
}

interface InvoicePreviewTaxBreakdown {
  taxRate: number;
  taxAmount: number;
}

interface InvoicePreviewView {
  title: string;
  status: string;
  issueDate?: string | Date | null;
  dueDate?: string | Date | null;
  currency: string;
  lineItems: InvoicePreviewLineItem[];
  taxBreakdown: InvoicePreviewTaxBreakdown[];
  subtotalNet: number;
  taxTotal: number;
  totalGross: number;
  balanceDue: number;
  /** Payment / delivery terms frozen on the invoice (customer invoices only). */
  terms?: Partial<DocumentTerms> | null;
  /** Document note (customer invoices only). */
  note?: string | null;
  /** The customer's references (customer invoices) or our order references (supplier invoices). */
  customerReferences?: CustomerReferences | null;
  /** Supplier invoices: the references are ours (title "Our references"). */
  supplierReferences?: boolean;
}

type AdminBillingMobilePanel = 'overview' | 'invoices';
type AdminBillingPerspective = 'customer' | 'supplier';

@Component({
  selector: 'framework-admin-billing-page',
  standalone: true,
  imports: [
    EmptyChartComponent,
    SupplierOrderReferencesFieldsComponent,
    SupplierSupportingDocumentsComponent,
    CustomerReferencesFieldsComponent,
    CustomerReferencesSummaryComponent,
    DeliveryChoiceComponent,
    FxNoticeComponent,
    FpcMoneyPipe,
    FpcDatePipe,
    DocumentTermsFieldsComponent,
    DocumentTermsSummaryComponent,
    DocumentNoteFieldComponent,
    DocumentNoteSummaryComponent,
    FpcBoardLaneComponent,
    FpcSectionRowComponent,
    FpcSectionColumnComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    NgApexchartsModule,
    BillingAdminUserSelectComponent,
    BillingAdminSubscriptionSelectComponent,
    BillingAdminSupplierSelectComponent,
    BillingAdminSupplierContractSelectComponent,
    InventoryArticleSelectComponent,
    CostCenterSelectComponent,
    VehicleSelectComponent,
    VehicleLabelComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcListToolbarComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcDataTableComponent,
    FpcKeyValueListComponent,
    FpcLaneHeaderComponent,
    FpcItemCardComponent,
    FpcTableCellDirective,
    FpcConfirmDialogComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcSummaryCardValueDirective,
    FpcTabComponent,
    FpcTabGroupComponent,
    PricingTotalsSummaryComponent,
    AdminInvoiceDunningModalComponent,
    DunningBadgesComponent,
  ],
  providers: [DatePipe],
  templateUrl: './admin-billing-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './admin-billing-page.component.scss',
})
export class AdminBillingPageComponent implements OnInit {
  /**
   * Embedded mode (Invoices tab of a customer profile): only the customer invoices of this user, with all invoice
   * actions; no page header, perspective switch, summary or statistics. `null` (routed page): the full billing page.
   */
  readonly embeddedUserId = input<string | null>(null);
  /** Embedded mode (Invoices tab of a supplier profile): only the supplier invoices of this supplier profile. */
  readonly embeddedSupplierId = input<string | null>(null);
  /** Rendered inside a profile detail tab: the invoices lane of one customer / supplier only. */
  readonly embedded = computed(() => !!this.embeddedUserId() || !!this.embeddedSupplierId());
  readonly billNowModalOpen = signal(false);
  readonly actionConfirmModalOpen = signal(false);
  readonly auditHistoryModalOpen = signal(false);
  readonly previewInvoiceModalOpen = signal(false);
  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  readonly issueModalOpen = signal(false);
  readonly deleteModalOpen = signal(false);

  @ViewChild('createInvoiceUserSelect') private createInvoiceUserSelect?: BillingAdminUserSelectComponent;
  @ViewChild('createInvoiceSubscriptionSelect')
  private createInvoiceSubscriptionSelect?: BillingAdminSubscriptionSelectComponent;
  @ViewChild('createInvoiceSupplierSelect') private createInvoiceSupplierSelect?: BillingAdminSupplierSelectComponent;
  @ViewChild('createInvoiceContractSelect')
  private createInvoiceContractSelect?: BillingAdminSupplierContractSelectComponent;
  @ViewChild('billNowUserSelect') private billNowUserSelect?: BillingAdminUserSelectComponent;

  private createInvoiceSubscriptionsRequest?: Subscription;

  private readonly adminBillingFacade = inject(AdminBillingFacade);
  private readonly notify = inject(NotifyService);
  private readonly themeService = inject(ThemeService);
  readonly invoiceManagerFacade = inject(AdminInvoiceManagerFacade);
  readonly supplierInvoiceManagerFacade = inject(AdminSupplierInvoiceManagerFacade);
  private readonly adminBillingService = inject(AdminBillingService);
  private readonly supplierInvoicesService = inject(AdminSupplierInvoicesService);
  private readonly supplierProfilesService = inject(AdminSupplierProfilesService);
  private readonly capabilitiesFacade = inject(BillingCapabilitiesFacade);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly datePipe = inject(DatePipe);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute, { optional: true });

  readonly pageTitle = $localize`:@@featureAdminBilling-title:Billing`;
  readonly perspectiveLabel = $localize`:@@featureAdminBilling-perspective:Perspective`;
  readonly customerTabLabel = $localize`:@@featureAdminBilling-customerTab:Customer`;
  readonly supplierTabLabel = $localize`:@@featureAdminBilling-supplierTab:Supplier`;
  readonly addInvoiceAriaLabel = $localize`:@@featureAdminInvoices-add:Add`;
  readonly billNowAriaLabel = $localize`:@@featureAdminBilling-billNow:Bill now`;

  readonly billingPerspective = signal<AdminBillingPerspective>('customer');
  readonly filtersCollapsed = signal(true);
  readonly filtersPanelTitle = $localize`:@@featureAdminBilling-filters:Filters`;
  readonly fromDate = signal('');
  readonly toDate = signal('');
  readonly groupBy = signal<'day' | 'month'>('day');
  readonly selectedUserId = signal<string | null>(null);
  /** Applied statistics scope for the toolbar strip: "Sep 29 – Oct 29, 2026 · By day · ACME GmbH". */
  readonly statisticsScopeLabel = computed(() => {
    const parts = [formatBillingDateRange(this.fromDate() || null, this.toDate() || null, '')].filter(Boolean);

    parts.push(
      this.groupBy() === 'month'
        ? $localize`:@@featureAdminBilling-scopeByMonth:By month`
        : $localize`:@@featureAdminBilling-scopeByDay:By day`,
    );

    const userId = this.selectedUserId();

    if (userId) {
      const user = this.users().find((entry) => entry.id === userId);

      parts.push(user?.email ?? getUnavailableLabel());
    }

    return parts.join(' · ');
  });
  readonly selectedSupplierId = signal<string | null>(null);
  readonly filtersOpen = computed(() => !this.filtersCollapsed());
  /** Applied range / grouping (+ party) in the URL (`?f=`); the drawer edits a draft until Apply (3.38 R12). */
  readonly filterState = fpcListQueryState({
    filters: {
      from: this.fromDate,
      to: this.toDate,
      groupBy: this.groupBy,
      user: this.selectedUserId,
      supplier: this.selectedSupplierId,
    },
    open: this.filtersOpen,
    changed: () => this.onApplyFilters(),
    // Clear all / chip removal restore the page's default range, not the empty initial values.
    defaults: () => this.defaultDates(),
  });
  /** Defaults of the date range (set with the page), so a custom range counts as one applied filter. */
  private readonly defaultDates = signal({ from: '', to: '' });
  readonly activeFilterCount = computed(() => {
    const f = this.filterState.applied();
    const d = this.defaultDates();

    return [f.from !== d.from || f.to !== d.to, f.groupBy !== 'day', !!f.user, !!f.supplier].filter(Boolean).length;
  });
  readonly supplierFilterOptions = signal<AdminSupplierProfileListItem[]>([]);
  /**
   * Customer invoices: search + page + size → `GET /admin/billing/invoices?limit&offset&search` (replace-page).
   * Synced to `?inv-q=&inv-p=&inv-n=` (deep links, e.g. from the action center).
   */
  readonly invoicePaging = dbServerPaging(
    (query) => {
      // Embedded in a supplier profile: no customer invoices at all.
      if (this.embeddedSupplierId()) return;

      const userId = this.embeddedUserId();

      // Embedded in a customer profile: only this customer's invoices (`?userId=`).
      this.invoiceManagerFacade.loadInvoices(userId ? { ...query, userId } : query);
    },
    { url: 'inv-', filters: () => [this.embeddedUserId(), this.embeddedSupplierId()] },
  );
  /** Supplier invoices (loaded only in the supplier perspective; `?perspective=supplier&sinv-q=` deep links). */
  readonly supplierInvoicePaging = dbServerPaging(
    (query) => {
      if (this.billingPerspective() !== 'supplier') return;

      const supplierId = this.embeddedSupplierId();

      // Embedded in a supplier profile: only this supplier's invoices (`?supplierId=`).
      this.supplierInvoiceManagerFacade.loadInvoices(supplierId ? { ...query, supplierId } : query);
    },
    { url: 'sinv-', filters: () => [this.billingPerspective(), this.embeddedSupplierId()] },
  );

  readonly mobilePanel = signal<AdminBillingMobilePanel>('overview');
  readonly taxRates = signal<TaxPreviewRates>({ standard: 19, reduced: 7 });
  readonly taxCategoryOptions = computed(() => {
    const rates = this.taxRates();

    return [
      { value: 'standard' as const, label: `Standard (${rates.standard}%)` },
      { value: 'reduced' as const, label: `Reduced (${rates.reduced}%)` },
    ];
  });
  readonly supplierTaxCategoryOptions = computed(() => [
    ...this.taxCategoryOptions(),
    {
      value: 'custom' as const,
      label: $localize`:@@featureAdminInvoices-lineTaxCategoryCustom:Custom`,
    },
  ]);

  readonly billNowScope = signal<'all' | 'user'>('all');
  billNowUserId = '';

  readonly pendingAction = signal<AdminInvoiceAction | null>(null);
  /** Footer action of the confirm-action modal: the verb of the pending action. */
  readonly actionConfirmLabel = computed(() => {
    switch (this.pendingAction()) {
      case 'markPaid':
        return DB_DL_MARK_PAID;
      case 'markUnpaid':
        return DB_DL_MARK_UNPAID;
      case 'writeOff':
        return DB_DL_WRITE_OFF;
      case 'refund':
        return DB_DL_REFUND;
      case 'send':
        return this.sendToCustomerLabel;
      case 'sendCreditNote':
        return this.sendCreditNoteLabel;
      case 'markSent':
      case 'markCreditNoteSent':
        return this.markSentLabel;
      default:
        return DB_DL_VOID;
    }
  });
  readonly sendToCustomerLabel = $localize`:@@featureAdminInvoices-sendToCustomer:Send to customer`;
  readonly sendCreditNoteLabel = $localize`:@@featureAdminInvoices-sendCreditNote:Send credit note`;
  readonly markSentLabel = $localize`:@@featureAdminInvoices-markSent:Mark as sent`;
  readonly markCreditNoteSentLabel = $localize`:@@featureAdminInvoices-markCreditNoteSent:Mark credit note as sent`;
  /** Letters can be sent (postal provider configured for the tenant). */
  readonly postalAvailable = toSignal(this.capabilitiesFacade.postalDeliveryAvailable$, { initialValue: false });
  /** Send / send credit note: email or letter. */
  readonly actionChannel = signal<DeliveryChoice>('email');
  /** Void with a postal provider: email, letter or no credit note sent yet. */
  readonly actionVoidDelivery = signal<DeliveryChoice>('email');
  /** Mark (credit note) as sent: date it was sent outside Decabill (`yyyy-mm-dd`, default today). */
  readonly actionSentAt = signal('');
  /** Issue dialog with a postal provider: email, letter or not sent yet. */
  issueDelivery: DeliveryChoice = 'email';
  /** Void: email the credit note right away (defaults to on when the invoice itself was sent). */
  readonly actionNotifyCustomer = signal(true);
  /** Issue dialog: email the invoice right away. */
  issueNotifyCustomer = true;
  /** Bulk void: email the credit notes right away. */
  bulkVoidNotifyCustomer = true;
  /**
   * Optional amount of mark paid (partial payment), write-off and refund; empty = the full open balance
   * (refund: the full customer credit).
   */
  readonly actionAmount = signal<number | null>(null);
  /** Upper bound of the amount: open balance (mark paid / write-off) or customer credit (refund). */
  readonly actionMaxAmount = computed(() => {
    const action = this.pendingAction();
    const balance = Number(this.pendingInvoice()?.balance ?? this.pendingSupplierInvoice()?.balanceDue ?? NaN);

    if (!Number.isFinite(balance)) return null;

    if (action === 'refund') return balance < 0 ? Math.abs(balance) : null;

    return action === 'markPaid' || action === 'writeOff' ? (balance > 0 ? balance : null) : null;
  });
  readonly actionAmountValid = computed(() => {
    const amount = this.actionAmount();

    if (amount == null || (amount as unknown) === '') return true;

    const value = Number(amount);
    const max = this.actionMaxAmount();

    return Number.isFinite(value) && value > 0 && (max == null || value <= max + 0.005);
  });
  /** Amount hint: what an empty field means and the upper bound. */
  readonly actionAmountHint = computed(() => {
    const max = this.actionMaxAmount();
    const currency = this.pendingSupplierInvoice()?.currency;
    const limit = max != null ? formatBillingMoney(max, currency) : null;

    switch (this.pendingAction()) {
      case 'markPaid':
        return limit
          ? $localize`:@@featureAdminBilling-amountHintPaid:Leave empty to record the full open balance (${limit}:amount:). A smaller amount records a partial payment.`
          : $localize`:@@featureAdminBilling-amountHintPaidNoLimit:Leave empty to record the full open balance. A smaller amount records a partial payment.`;
      case 'writeOff':
        return limit
          ? $localize`:@@featureAdminBilling-amountHintWriteOff:Leave empty to write off the full open balance (${limit}:amount:).`
          : $localize`:@@featureAdminBilling-amountHintWriteOffNoLimit:Leave empty to write off the full open balance.`;
      case 'refund':
        return limit
          ? $localize`:@@featureAdminBilling-amountHintRefund:Leave empty to refund the full customer credit (${limit}:amount:).`
          : $localize`:@@featureAdminBilling-amountHintRefundNoLimit:Leave empty to refund the full customer credit.`;
      default:
        return null;
    }
  });
  readonly actionReason = signal('');
  /** Note printed on the credit note when voiding a customer invoice. */
  readonly actionNote = signal('');
  readonly actionPaidAt = signal('');
  readonly pendingInvoice = signal<AdminInvoiceListItem | null>(null);
  readonly pendingSupplierInvoice = signal<AdminSupplierInvoiceListItem | null>(null);
  readonly auditInvoiceId = signal<string | null>(null);
  readonly supplierAuditInvoiceId = signal<string | null>(null);
  readonly supplierAuditLogs = signal<BillingAuditLogResponse[]>([]);
  readonly supplierAuditLogsTotal = signal(0);
  readonly supplierAuditLogsLoading = signal(false);
  /** Audit log paging (built-in pager of the nested table; replace-page) for customer and supplier invoices. */
  readonly auditPage = signal(1);
  readonly auditPageSize = signal(25);
  private readonly auditOpenCount = signal(0);
  private supplierAuditRequest?: Subscription;
  readonly previewLoading = signal(false);
  readonly previewDetail = signal<InvoicePreviewView | null>(null);
  /** Footer Download of the preview modal (customer PDF or supplier document); `null` when none is stored. */
  readonly previewDownload = signal<(() => void) | null>(null);
  readonly downloadLabel = DB_DL_DOWNLOAD;
  readonly einvoiceXmlLabel = DB_DL_EINVOICE_XML;
  readonly bookingsLabel = DB_DL_BOOKINGS;
  /** Customer invoice shown in the preview (settlement history, e-invoice, bookings); `null` for supplier invoices. */
  readonly previewInvoice = signal<AdminInvoiceListItem | null>(null);
  readonly settlements = toSignal(this.invoiceManagerFacade.settlements$, {
    initialValue: [] as InvoiceSettlementResponse[],
  });
  readonly settlementsLoading = toSignal(this.invoiceManagerFacade.settlementsLoading$, { initialValue: false });
  /** Accounting module active: the invoice detail links to its journal bookings; supplier lines get accounts. */
  readonly accountingEnabled = toSignal(this.capabilitiesFacade.accountingEnabled$, { initialValue: false });

  readonly summary$ = this.adminBillingFacade.summary$;
  readonly summaryLoading$ = this.adminBillingFacade.summaryLoading$;
  readonly summaryError$ = this.adminBillingFacade.summaryError$;
  readonly activeSubscriptionsLabel = $localize`:@@featureAdminBilling-activeSubscriptions:Active subscriptions`;
  readonly openOverdueCountLabel = $localize`:@@featureAdminBilling-openOverdueCount:Open and overdue invoices`;
  readonly openOverdueTotalLabel = $localize`:@@featureAdminBilling-openOverdueTotal:Open total amount`;
  readonly unbilledTotalLabel = $localize`:@@featureAdminBilling-unbilledTotal:Unbilled amount`;
  readonly supplierInvoiceCountLabel = $localize`:@@featureAdminBilling-supplierInvoiceCount:Supplier invoices`;
  readonly supplierOpenCountLabel = $localize`:@@featureAdminBilling-supplierOpenCount:Open expenses`;
  readonly supplierOpenTotalLabel = $localize`:@@featureAdminBilling-supplierOpenTotal:Open total amount`;
  readonly supplierExpenseTotalLabel = $localize`:@@featureAdminBilling-supplierExpenseTotal:Total expenses`;
  readonly billNowLoading$ = this.adminBillingFacade.billNowLoading$;
  readonly billNowResult$ = this.adminBillingFacade.billNowResult$;
  readonly billNowError$ = this.adminBillingFacade.billNowError$;
  readonly actionLoading$ = this.invoiceManagerFacade.actionLoading$;
  /** Failure of the last invoice action (void, send, mark paid, ...): shown in the confirm dialog. */
  readonly actionError$ = this.invoiceManagerFacade.mutationError$;
  readonly statisticsSummary$ = this.adminBillingFacade.statisticsSummary$;
  readonly statisticsSummaryLoading$ = this.adminBillingFacade.statisticsSummaryLoading$;
  readonly statisticsByProduct$ = this.adminBillingFacade.statisticsByProduct$;
  readonly statisticsByProductLoading$ = this.adminBillingFacade.statisticsByProductLoading$;
  readonly statisticsByCountry$ = this.adminBillingFacade.statisticsByCountry$;
  readonly statisticsByCountryLoading$ = this.adminBillingFacade.statisticsByCountryLoading$;
  readonly statisticsDunning$ = this.adminBillingFacade.statisticsDunning$;
  readonly statisticsDunningLoading$ = this.adminBillingFacade.statisticsDunningLoading$;
  readonly statisticsError$ = this.adminBillingFacade.statisticsError$;
  readonly auditLogsByInvoice$ = this.adminBillingFacade.auditLogsByInvoice$;
  readonly auditLogsLoading$ = this.adminBillingFacade.auditLogsLoading$;

  readonly invoicesLoading$ = this.invoiceManagerFacade.loading$;
  readonly invoicesCreating$ = this.invoiceManagerFacade.creating$;
  readonly invoicesUpdating$ = this.invoiceManagerFacade.updating$;
  readonly invoicesIssuing$ = this.invoiceManagerFacade.issuing$;
  readonly invoicesDeleting$ = this.invoiceManagerFacade.deleting$;
  readonly invoicesError$ = this.invoiceManagerFacade.error$;
  /** Failure of the last create / update / issue / delete / action of a customer invoice (open dialog). */
  readonly invoicesMutationError = toSignal(this.invoiceManagerFacade.mutationError$, { initialValue: null });
  readonly invoicesTotal = toSignal(this.invoiceManagerFacade.total$, { initialValue: 0 });
  readonly invoicesError = toSignal(this.invoiceManagerFacade.error$, { initialValue: null });

  readonly invoices$ = this.invoiceManagerFacade.invoices$;

  readonly supplierSummary$ = this.supplierInvoiceManagerFacade.summary$;
  readonly supplierSummaryLoading$ = this.supplierInvoiceManagerFacade.summaryLoading$;
  readonly supplierSummaryError$ = this.supplierInvoiceManagerFacade.summaryError$;
  readonly supplierInvoicesLoading$ = this.supplierInvoiceManagerFacade.loading$;
  readonly supplierInvoicesCreating$ = this.supplierInvoiceManagerFacade.creating$;
  readonly supplierInvoicesUpdating$ = this.supplierInvoiceManagerFacade.updating$;
  readonly supplierInvoicesIssuing$ = this.supplierInvoiceManagerFacade.issuing$;
  readonly supplierInvoicesDeleting$ = this.supplierInvoiceManagerFacade.deleting$;
  readonly supplierInvoicesParsing$ = this.supplierInvoiceManagerFacade.parsing$;
  readonly supplierParsePreview$ = this.supplierInvoiceManagerFacade.parsePreview$;
  readonly supplierParseError$ = this.supplierInvoiceManagerFacade.parseError$;
  readonly supplierActionLoading$ = this.supplierInvoiceManagerFacade.actionLoading$;
  readonly supplierInvoicesError$ = this.supplierInvoiceManagerFacade.error$;
  readonly supplierMutationError$ = this.supplierInvoiceManagerFacade.mutationError$;
  /** Failure of the last create / update / issue / delete / action of a supplier invoice (open dialog). */
  readonly supplierMutationError = toSignal(this.supplierInvoiceManagerFacade.mutationError$, { initialValue: null });
  readonly supplierInvoicesTotal = toSignal(this.supplierInvoiceManagerFacade.total$, { initialValue: 0 });
  readonly supplierInvoicesError = toSignal(this.supplierInvoiceManagerFacade.error$, { initialValue: null });
  readonly supplierInvoices$ = this.supplierInvoiceManagerFacade.invoices$;

  readonly users = toSignal(this.authFacade.users$, { initialValue: [] as UserResponseDto[] });
  readonly summary = toSignal(this.summary$, { initialValue: null });
  readonly statisticsSummary = toSignal(this.statisticsSummary$, { initialValue: null });
  readonly statisticsByProduct = toSignal(this.statisticsByProduct$, { initialValue: null });
  readonly statisticsByCountry = toSignal(this.statisticsByCountry$, { initialValue: null });
  readonly statisticsDunning = toSignal(this.statisticsDunning$, { initialValue: null });
  readonly auditLogsByInvoice = toSignal(this.auditLogsByInvoice$, {
    initialValue: {} as Record<string, BillingAuditLogResponse[]>,
  });
  private readonly auditLogsTotalByInvoice = toSignal(this.adminBillingFacade.auditLogsTotalByInvoice$, {
    initialValue: {} as Record<string, number>,
  });
  private readonly customerAuditLogsLoading = toSignal(this.auditLogsLoading$, { initialValue: false });
  /** Server total of the open audit log (customer or supplier invoice). */
  readonly auditLogsTotal = computed(() => {
    if (this.supplierAuditInvoiceId()) return this.supplierAuditLogsTotal();

    const id = this.auditInvoiceId();

    return id ? (this.auditLogsTotalByInvoice()[id] ?? 0) : 0;
  });
  readonly auditLoading = computed(() =>
    this.supplierAuditInvoiceId() ? this.supplierAuditLogsLoading() : this.customerAuditLogsLoading(),
  );
  /** Loads the requested audit page whenever the open invoice, the page or the size changes (replace-page). */
  private readonly loadAuditPage = effect(() => {
    const invoiceId = this.auditInvoiceId();
    const supplierInvoiceId = this.supplierAuditInvoiceId();
    const page = this.auditPage();
    const pageSize = this.auditPageSize();

    this.auditOpenCount();
    untracked(() => {
      if (supplierInvoiceId) this.loadSupplierAuditLogs(supplierInvoiceId, page, pageSize);
      else if (invoiceId) this.adminBillingFacade.loadAuditLogs(invoiceId, page, pageSize);
    });
  });
  readonly invoices = toSignal(this.invoices$, { initialValue: [] as AdminInvoiceListItem[] });
  readonly supplierInvoices = toSignal(this.supplierInvoices$, { initialValue: [] as AdminSupplierInvoiceListItem[] });
  readonly supplierSummary = toSignal(this.supplierSummary$, { initialValue: null });

  readonly createInvoiceSubscriptions = signal<SubscriptionResponse[]>([]);
  readonly createInvoiceSubscriptionsLoading = signal(false);

  private readonly locale = inject(LOCALE_ID);
  readonly invoicesTitle = $localize`:@@featureAdminBilling-invoicesTitle:Invoices`;
  readonly invoiceSearchPlaceholder = $localize`:@@featureAdminInvoices-searchPlaceholder:Search invoices`;
  readonly supplierInvoiceSearchPlaceholder = $localize`:@@featureAdminSupplierInvoices-searchPlaceholder:Search supplier invoices`;
  readonly auditHistoryLabel = $localize`:@@featureAdminBilling-auditHistoryTitle:Audit history`;
  readonly voidLabel = $localize`:@@featureAdminInvoices-voidButtonTitle:Void invoice`;
  readonly markPaidLabel = $localize`:@@featureAdminInvoices-markPaidButtonTitle:Mark as paid`;
  readonly deleteDraftsLabel = $localize`:@@featureAdminBilling-deleteDraftsSelected:Delete drafts`;

  /** Customer invoices: State · Invoice · customer · amount · created. */
  readonly invoiceColumns: FpcTableColumn<AdminInvoiceListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@featureInvoices-colStatus:Status`,
      type: 'state',
      state: (inv) =>
        invoiceState(inv.status, {
          unsent: inv.canSend === true || inv.canSendCreditNote === true,
          heldForOffer: inv.heldForOffer === true,
        }),
    },
    {
      id: 'invoice',
      label: $localize`:@@featureInvoices-colInvoice:Invoice`,
      value: (inv) => this.invoiceDisplayTitle(inv),
      required: true,
      priority: 1,
    },
    {
      id: 'customer',
      label: $localize`:@@featureAdminBilling-colCustomer:Customer`,
      value: (inv) => getCustomerLabel(inv),
      priority: 1,
    },
    {
      id: 'amount',
      label: $localize`:@@featureInvoices-colTotal:Total`,
      value: (inv) => formatBillingMoney(Number(inv.totalGross ?? inv.balance ?? 0), inv.currency),
      align: 'end',
      priority: 2,
    },
    {
      id: 'created',
      label: $localize`:@@featureInvoices-colCreated:Created`,
      value: (inv) => this.formatDate(inv.createdAt),
      priority: 2,
    },
    {
      id: 'dunning',
      label: $localize`:@@featureAdminInvoices-colDunning:Dunning`,
      // Fits the level and status badges side by side (e.g. "Stufe 9" + "Im Mahnverfahren"); the narrow lane scrolls
      // sideways instead of clipping the second badge.
      width: '14rem',
      // Sorts by level; the cell shows level and status badges.
      value: (inv) => (inv.dunningStatus ? (inv.dunningLevel ?? 0) : ''),
      priority: 2,
    },
  ];

  /** Supplier invoices: State · Invoice · supplier · amount · issue date · due date. */
  /** Embedded on a profile page every row belongs to that customer / supplier: its column is left out. */
  readonly invoiceTableColumns = computed(() =>
    this.embedded() ? this.invoiceColumns.filter((column) => column.id !== 'customer') : this.invoiceColumns,
  );
  readonly supplierInvoiceTableColumns = computed(() =>
    this.embedded()
      ? this.supplierInvoiceColumns.filter((column) => column.id !== 'supplier')
      : this.supplierInvoiceColumns,
  );

  readonly supplierInvoiceColumns: FpcTableColumn<AdminSupplierInvoiceListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@featureInvoices-colStatus:Status`,
      type: 'state',
      state: (inv) => invoiceState(inv.status),
    },
    {
      id: 'invoice',
      label: $localize`:@@featureInvoices-colInvoice:Invoice`,
      value: (inv) => this.supplierInvoiceDisplayTitle(inv),
      required: true,
      priority: 1,
    },
    {
      id: 'supplier',
      label: $localize`:@@featureAdminBilling-colSupplier:Supplier`,
      value: (inv) => this.supplierInvoiceLabel(inv),
      priority: 1,
    },
    {
      id: 'amount',
      label: $localize`:@@featureInvoices-colTotal:Total`,
      value: (inv) => formatBillingMoney(Number(inv.totalGross ?? 0), inv.currency),
      align: 'end',
      priority: 2,
    },
    {
      id: 'issued',
      label: $localize`:@@featureAdminSupplierInvoices-issueDate:Issue date`,
      value: (inv) => (inv.issueDate ? this.formatDate(inv.issueDate) : ''),
      priority: 2,
    },
    {
      id: 'due',
      label: $localize`:@@featureAdminSupplierInvoices-dueDate:Due date`,
      value: (inv) => (inv.dueDate ? this.formatDate(inv.dueDate) : ''),
      priority: 3,
    },
  ];

  /** Audit history (modal): Process · Time · Message. */
  readonly auditColumns: FpcTableColumn<BillingAuditLogResponse>[] = [
    {
      id: 'process',
      label: $localize`:@@featureAdminBilling-colProcess:Process`,
      value: (log) => log.process,
      required: true,
      priority: 1,
    },
    { id: 'time', label: $localize`:@@featureProjectDetail-colTime:Time`, value: (log) => log.createdAt, priority: 1 },
    {
      id: 'message',
      label: $localize`:@@featureAdminBilling-colMessage:Message`,
      value: (log) => log.message,
      priority: 2,
    },
  ];

  readonly selectedInvoices = signal<readonly string[]>([]);
  readonly selectedSupplierInvoices = signal<readonly string[]>([]);
  readonly pendingBulk = signal<'void' | 'delete' | 'supplier-delete' | null>(null);
  readonly bulkConfirmTitle = computed(() =>
    this.pendingBulk() === 'void'
      ? $localize`:@@featureAdminBilling-bulkVoidTitle:Void invoices?`
      : $localize`:@@featureAdminBilling-bulkDeleteTitle:Delete drafts?`,
  );
  readonly bulkConfirmLabel = computed(() => (this.pendingBulk() === 'void' ? DB_DL_VOID : DB_DL_DELETE));
  readonly bulkConfirmMessage = computed(() => {
    const pending = this.pendingBulk();
    const count =
      pending === 'void'
        ? this.invoiceBulkTargets('void').length
        : pending === 'delete'
          ? this.invoiceBulkTargets('delete').length
          : this.supplierBulkTargets('delete').length;

    return pending === 'void'
      ? $localize`:@@featureAdminBilling-bulkVoidMessage:${count}:count: selected invoices will be voided (a credit note is issued for each). This cannot be undone.`
      : $localize`:@@featureAdminBilling-bulkDeleteMessage:${count}:count: selected drafts will be deleted. This cannot be undone.`;
  });

  readonly invoiceMenu = (inv: AdminInvoiceListItem): FpcMenuItem[] => {
    const menu: FpcMenuItem[] = [];

    if (inv.heldForOffer) {
      // Held for an accepted offer: locked to the accepted lines, only issued (release date on the offer).
      menu.push({ id: 'issue', label: DB_DL_ISSUE, icon: 'send' });
    } else if (this.isDraft(inv)) {
      menu.push(
        { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
        { id: 'issue', label: DB_DL_ISSUE, icon: 'send' },
        { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true },
      );
    } else {
      if (this.canPreviewInvoice(inv)) menu.push({ id: 'preview', label: DB_DL_PREVIEW, icon: 'eye' });

      if (this.canMarkPaid(inv)) menu.push({ id: 'markPaid', label: DB_DL_MARK_PAID, icon: 'check2-circle' });

      if (this.canMarkUnpaid(inv))
        menu.push({ id: 'markUnpaid', label: DB_DL_MARK_UNPAID, icon: 'arrow-counterclockwise' });

      if (this.canRefund(inv)) menu.push({ id: 'refund', label: DB_DL_REFUND, icon: 'cash-coin' });

      if (inv.canSend) {
        menu.push({ id: 'send', label: this.sendToCustomerLabel, icon: 'send' });
        menu.push({ id: 'mark-sent', label: this.markSentLabel, icon: 'send-check' });
      }

      if (inv.canSendCreditNote) {
        menu.push({ id: 'send-credit-note', label: this.sendCreditNoteLabel, icon: 'envelope-arrow-up' });
        menu.push({ id: 'mark-credit-note-sent', label: this.markCreditNoteSentLabel, icon: 'send-check' });
      }

      if (inv.canDownload) {
        menu.push({ id: 'download', label: DB_DL_DOWNLOAD_PDF, icon: 'file-earmark-pdf' });
        menu.push({ id: 'download-einvoice', label: DB_DL_EINVOICE_XML, icon: 'filetype-xml' });
      }

      if (inv.canDownloadVoidDocument) {
        menu.push({ id: 'download-void', label: DB_DL_VOID_PDF, icon: 'file-earmark-x' });
      }

      if (inv.canDownloadEffortReport) {
        menu.push({ id: 'download-time', label: DB_DL_EFFORT_REPORT, icon: 'file-earmark-text' });
      }

      if (this.canWriteOff(inv)) {
        menu.push({ id: 'writeOff', label: DB_DL_WRITE_OFF, icon: 'journal-x', danger: true, dividerBefore: true });
      }

      if (this.canVoid(inv))
        menu.push({
          id: 'void',
          label: DB_DL_VOID,
          icon: 'x-octagon',
          danger: true,
          dividerBefore: !this.canWriteOff(inv),
        });

      if (this.hasDunning(inv)) {
        menu.push({ id: 'dunning', label: this.dunningMenuLabel, icon: 'envelope-exclamation', dividerBefore: true });
      }

      menu.push({
        id: 'history',
        label: DB_DL_HISTORY,
        icon: 'clock-history',
        dividerBefore: !this.hasDunning(inv),
      });
    }

    menu.push(dbCopyIdItem());

    return menu;
  };

  readonly dunningMenuLabel = $localize`:@@featureAdminInvoices-dunningMenu:Dunning`;
  readonly dunningModalOpen = signal(false);
  readonly dunningInvoice = signal<AdminInvoiceListItem | null>(null);

  readonly supplierInvoiceMenu = (inv: AdminSupplierInvoiceListItem): FpcMenuItem[] => {
    const menu: FpcMenuItem[] = [];

    if (this.isDraft(inv)) {
      menu.push(
        { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
        { id: 'issue', label: DB_DL_ARCHIVE, icon: 'archive' },
      );

      if (this.canDownloadSupplierInvoice(inv)) {
        menu.push({ id: 'download', label: DB_DL_DOWNLOAD, icon: 'file-earmark-arrow-down' });
      }

      menu.push({ id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true });
    } else {
      if (this.canPreviewSupplierInvoice(inv)) menu.push({ id: 'preview', label: DB_DL_PREVIEW, icon: 'eye' });

      if (this.canMarkPaid(inv)) menu.push({ id: 'markPaid', label: DB_DL_MARK_PAID, icon: 'check2-circle' });

      if (this.canMarkUnpaid(inv))
        menu.push({ id: 'markUnpaid', label: DB_DL_MARK_UNPAID, icon: 'arrow-counterclockwise' });

      if (this.canDownloadSupplierInvoice(inv)) {
        menu.push({ id: 'download', label: DB_DL_DOWNLOAD, icon: 'file-earmark-arrow-down' });
      }

      if (this.canVoid(inv))
        menu.push({ id: 'void', label: DB_DL_VOID, icon: 'x-octagon', danger: true, dividerBefore: true });

      menu.push({ id: 'history', label: DB_DL_HISTORY, icon: 'clock-history', dividerBefore: true });
    }

    menu.push(dbCopyIdItem());

    return menu;
  };

  readonly selectedAuditLogs = computed(() => {
    const supplierId = this.supplierAuditInvoiceId();

    if (supplierId) {
      return this.supplierAuditLogs();
    }

    const id = this.auditInvoiceId();

    if (!id) return [] as BillingAuditLogResponse[];

    return this.auditLogsByInvoice()[id] ?? [];
  });

  readonly turnoverChartTitle = $localize`:@@featureAdminBilling-chartTurnoverTitle:Turnover over time`;
  readonly expensesChartTitle = $localize`:@@featureAdminBilling-chartExpensesTitle:Expenses over time`;
  readonly productChartTitle = $localize`:@@featureAdminBilling-chartProductTitle:Turnover by product`;
  readonly countryChartTitle = $localize`:@@featureAdminBilling-chartCountryTitle:Turnover by country`;
  readonly dunningChartTitle = $localize`:@@featureAdminBilling-chartDunningTitle:Dunning and collection`;
  readonly dunningLevelChartTitle = $localize`:@@featureAdminBilling-chartDunningLevelTitle:Open receivables by dunning level`;

  readonly seriesChartOptions = computed(() => {
    const summary = this.statisticsSummary();

    return this.buildSeriesChart(summary?.series ?? [], undefined, summary?.currency);
  });
  readonly expenseSeriesChartOptions = computed(() => {
    const summary = this.supplierSummary();

    return this.buildSeriesChart(
      summary?.series ?? [],
      $localize`:@@featureAdminBilling-chartExpensesSeries:Expenses`,
      summary?.currency,
    );
  });
  readonly donutChartOptions = computed(() => {
    const byProduct = this.statisticsByProduct();

    return this.buildDonutChart(byProduct?.items ?? [], byProduct?.currency);
  });
  readonly countryDonutChartOptions = computed(() => {
    const byCountry = this.statisticsByCountry();

    return this.buildCountryDonutChart(byCountry?.items ?? [], byCountry?.currency);
  });
  /** Dunning money flows over the period; null when nothing happened (all totals 0). */
  readonly dunningChartOptions = computed(() => {
    const dunning = this.statisticsDunning();

    if (!dunning?.totals || Object.values(dunning.totals).every((value) => !value)) return null;

    return this.buildDunningSeriesChart(dunning.series, dunning.currency);
  });
  /** Today's open receivables per dunning state (snapshot; customer filter only). */
  readonly dunningLevelChartOptions = computed(() => {
    const dunning = this.statisticsDunning();

    return this.buildDunningLevelDonutChart(dunning?.byLevel ?? [], dunning?.currency);
  });
  /**
   * Amounts left out for lack of an exchange rate, in one notice above the lanes. The summary cards, the turnover
   * (summary, product and country share one list) and the dunning figures can contain the same invoices: per currency
   * the largest amount.
   */
  readonly customerUnconverted = computed(() =>
    largestUnconvertedPerCurrency(
      this.summary()?.unconverted,
      this.statisticsSummary()?.unconverted,
      this.statisticsDunning()?.unconverted,
    ),
  );

  createUserId = '';
  createSubscriptionId = '';
  createInvoiceType: AdminBillingPerspective = 'customer';
  createSupplierId = '';
  createContractNumber = '';
  createInvoiceNumber = '';
  /** Our purchase order the supplier invoices against (BT-13), its date and the buyer reference (BT-10). */
  readonly createOurOrderReference = signal<string | null>('');
  readonly createOurOrderDate = signal<string | null>('');
  readonly createSupplierBuyerReference = signal<string | null>('');
  createIssueDate = '';
  createDueDate = '';
  createSupplierFile: File | null = null;
  createSupplierLineItems: SupplierInvoiceFormLineItem[] = [this.emptySupplierLineItem()];
  editSupplierInvoiceId = '';
  /** Currency of the invoice being edited (draft totals are shown in it); new invoices are EUR. */
  editDocumentCurrency: string | null = null;
  /** Scopes the contract typeahead in the edit modal. */
  editSupplierId = '';
  editSupplierLineItems: SupplierInvoiceFormLineItem[] = [this.emptySupplierLineItem()];
  editSupplierContractNumber = '';
  editSupplierInvoiceNumber = '';
  readonly editOurOrderReference = signal<string | null>('');
  readonly editOurOrderDate = signal<string | null>('');
  readonly editSupplierBuyerReference = signal<string | null>('');
  editSupplierIssueDate = '';
  editSupplierDueDate = '';
  issueSupplierInvoiceId = '';
  issueSupplierInvoiceNumber = '';
  issueSupplierIssueDate = '';
  issueSupplierDueDate = '';
  deleteSupplierInvoice: AdminSupplierInvoiceListItem | null = null;
  createLineItems: InvoiceFormLineItem[] = [this.emptyLineItem()];
  /** Document note of the manual invoice (printed on the PDF, embedded as BT-22). */
  createNote = '';
  /** The customer's references of the manual invoice (empty: the subscription's). */
  readonly createReferences = signal(emptyCustomerReferencesForm());
  readonly ourReferencesHeading = $localize`:@@featureSupplierReferences-previewTitle:Our references`;
  readonly editReferences = signal(emptyCustomerReferencesForm());
  editInvoiceId = '';
  editLineItems: InvoiceFormLineItem[] = [this.emptyLineItem()];
  editNote = '';
  issueInvoiceId = '';
  /** The draft to issue is held for an accepted offer: its terms are the offer's (no terms fields). */
  issueHeldForOffer = false;
  /** Payment terms (`dueInDays`) and delivery terms for the manual invoice; empty fields inherit. */
  issueTermsForm: DocumentTermsFormModel = emptyDocumentTermsForm();
  deleteInvoice: AdminInvoiceListItem | null = null;

  customerLabel(row: CustomerLabelSource): string {
    return getCustomerLabel(row);
  }

  customerTitle(row: CustomerLabelSource): string | null {
    return getCustomerSecondaryLabel(row);
  }

  ngOnInit(): void {
    if (this.embedded()) {
      // Profile tab: the perspective follows the profile (no switch, `?perspective=` ignored), the invoices lane
      // is the only panel (also on phones); no summary, statistics or customer list needed.
      this.billingPerspective.set(this.embeddedSupplierId() ? 'supplier' : 'customer');
      this.mobilePanel.set('invoices');
      this.refreshTaxRates(this.embeddedUserId() ?? undefined);
    } else {
      this.followPerspectiveLinks();
      this.restoreFilters();
      this.setDefaultDates(false);
      this.adminBillingFacade.loadSummary();
      this.loadStatistics();
      this.authFacade.loadUsers();
      this.refreshTaxRates();
    }

    this.supplierParsePreview$
      .pipe(
        filter((preview) => !!preview),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((preview) => {
        if (!preview) return;

        if (preview.issueDate) this.createIssueDate = preview.issueDate.slice(0, 10);

        // References of the e-invoice fill empty fields only (typed values win).
        if (preview.invoiceNumber && !this.createInvoiceNumber.trim()) this.createInvoiceNumber = preview.invoiceNumber;

        if (preview.orderReference && !this.createOurOrderReference()?.trim()) {
          this.createOurOrderReference.set(preview.orderReference);
        }

        if (preview.buyerReference && !this.createSupplierBuyerReference()?.trim()) {
          this.createSupplierBuyerReference.set(preview.buyerReference);
        }

        if (preview.contractReference && !this.createContractNumber.trim()) {
          this.createContractNumber = preview.contractReference;
        }

        if (preview.dueDate) this.createDueDate = preview.dueDate.slice(0, 10);

        if (preview.lineItems.length > 0) {
          this.createSupplierLineItems = preview.lineItems.map((line) => this.mapParsedSupplierLine(line));
        }
      });

    this.billNowResult$
      .pipe(
        pairwise(),
        filter(([prev, next]) => !prev && !!next),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([, result]) => {
        hideBillingModal(this.billNowModalOpen);
        this.refreshDashboard();

        if (result) {
          const userCount = result.userCount;
          const requestId = result.requestId;

          this.notify.success(
            $localize`:@@featureAdminBilling-billNowResult:Billing queued for ${userCount}:INTERPOLATION: customer(s). Request ID: ${requestId}:INTERPOLATION_1:.`,
          );
        }
      });

    this.registerModalCloseWatchers();
    this.capabilitiesFacade.loadCapabilities();
  }

  onFiltersOpenChange(open: boolean): void {
    this.filtersCollapsed.set(!open);
    this.persistFilters();
  }

  onApplyFilters(): void {
    this.filtersCollapsed.set(true);
    this.persistFilters();
    this.reloadActiveStatistics();
  }

  onResetFilters(): void {
    this.setDefaultDates();
    this.groupBy.set('day');
    this.selectedUserId.set(null);
    this.selectedSupplierId.set(null);
    this.filtersCollapsed.set(true);
    this.persistFilters();
    this.reloadActiveStatistics();
  }

  openBillNowModal(): void {
    this.billNowScope.set('all');
    this.billNowUserId = '';
    showBillingModal(this.billNowModalOpen);
    queueMicrotask(() => this.billNowUserSelect?.reset());
  }

  /**
   * Deep links into a perspective (`?perspective=supplier&sinv-q=`, e.g. from the action center or the quick search),
   * also while the page is open. Searching in the other perspective's list does not switch back.
   */
  private followPerspectiveLinks(): void {
    let last = '';

    this.route?.queryParamMap?.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const perspective = params.get('perspective');

      if (perspective !== 'customer' && perspective !== 'supplier') return;

      const link = `${perspective} ${params.get(perspective === 'supplier' ? 'sinv-q' : 'inv-q') ?? ''}`;

      if (link !== last && perspective !== this.billingPerspective()) this.onBillingPerspectiveChange(perspective);

      last = link;
    });
  }

  onBillingPerspectiveChange(perspective: AdminBillingPerspective): void {
    this.billingPerspective.set(perspective);

    if (perspective === 'supplier') {
      this.loadSupplierDashboard();
    }
  }

  onBillingPerspectiveTabChange(perspective: string | null): void {
    if (perspective !== 'customer' && perspective !== 'supplier') {
      return;
    }

    this.onBillingPerspectiveChange(perspective);
  }

  onMobilePanelTabChange(tabId: string | null): void {
    if (tabId === 'overview' || tabId === 'invoices') {
      this.mobilePanel.set(tabId);
    }
  }

  openCreateModal(): void {
    this.resetCreateForm();
    this.createInvoiceType = this.billingPerspective();

    const embeddedUserId = this.embeddedUserId();

    if (embeddedUserId) {
      // Embedded in a customer profile: the customer is fixed (no picker); same effects as picking it.
      this.createUserId = embeddedUserId;
      this.onCreateInvoiceUserChanged(embeddedUserId);
    } else {
      this.refreshTaxRates();
    }

    // Embedded in a supplier profile: the supplier is fixed (no picker); the contract select is scoped to it.
    this.createSupplierId = this.embeddedSupplierId() ?? '';
    this.showMutationModal(this.createModalOpen);
    queueMicrotask(() => {
      this.createInvoiceUserSelect?.reset();
      this.createInvoiceSubscriptionSelect?.reset();
      this.createInvoiceSupplierSelect?.reset();
      this.createInvoiceContractSelect?.reset();
    });
  }

  onCreateInvoiceUserChanged(userId: string): void {
    this.createSubscriptionId = '';
    this.createInvoiceSubscriptionSelect?.reset();
    this.loadCreateInvoiceSubscriptions(userId);
    this.refreshTaxRates(userId || undefined);
  }

  /** Currency of draft totals per line editor target (edit: the document currency; create: EUR). */
  draftCurrency(target: string): string | null {
    return target === 'edit' || target === 'editSupplier' ? this.editDocumentCurrency : null;
  }

  openEditModal(invoice: AdminInvoiceListItem): void {
    this.editSupplierInvoiceId = '';
    this.editInvoiceId = invoice.id;
    this.refreshTaxRates(invoice.userId);
    this.adminBillingService.getManualInvoiceDetail(invoice.id).subscribe({
      next: (detail) => {
        this.editDocumentCurrency = detail.currency ?? invoice.currency ?? null;
        this.editLineItems =
          detail.lineItems.length > 0
            ? detail.lineItems.map((line, index) => ({
                description: line.description,
                quantity: line.quantity,
                unitPriceNet: line.unitPriceNet,
                taxCategory: line.taxCategory as 'standard' | 'reduced',
                positionType: line.inventoryArticleId ? ('article' as const) : ('standard' as const),
                inventoryArticleId: line.inventoryArticleId ?? null,
                costCenterId: detail.lineCostCenterIds?.[index] ?? null,
              }))
            : [this.emptyLineItem()];
        this.editNote = detail.note ?? '';
        this.editReferences.set(customerReferencesToForm(detail.customerReferences));
        this.showMutationModal(this.editModalOpen);
      },
    });
  }

  openIssueModal(invoice: AdminInvoiceListItem): void {
    this.issueInvoiceId = invoice.id;
    this.issueHeldForOffer = invoice.heldForOffer === true;
    this.issueNotifyCustomer = true;
    this.issueDelivery = 'email';
    this.issueTermsForm = emptyDocumentTermsForm();
    this.showMutationModal(this.issueModalOpen);
  }

  openDeleteModal(invoice: AdminInvoiceListItem): void {
    this.deleteSupplierInvoice = null;
    this.deleteInvoice = invoice;
    this.showMutationModal(this.deleteModalOpen);
  }

  submitBillNow(): void {
    const dto = this.billNowScope() === 'user' && this.billNowUserId ? { userId: this.billNowUserId } : {};

    this.adminBillingFacade.billNow(dto);
  }

  submitCreate(): void {
    if (this.createInvoiceType === 'supplier') {
      if (!this.createSupplierId || !this.hasValidSupplierLineItems(this.createSupplierLineItems)) return;

      const formData = new FormData();

      formData.append('supplierId', this.createSupplierId);

      if (this.createContractNumber.trim()) {
        formData.append('contractNumber', this.createContractNumber.trim());
      }

      if (this.createInvoiceNumber.trim()) {
        formData.append('invoiceNumber', this.createInvoiceNumber.trim());
      }

      const ourOrderReference = this.createOurOrderReference()?.trim();
      const buyerReference = this.createSupplierBuyerReference()?.trim();

      if (ourOrderReference) {
        formData.append('ourOrderReference', ourOrderReference);

        if (this.createOurOrderDate()) formData.append('ourOrderDate', this.createOurOrderDate() as string);
      }

      if (buyerReference) formData.append('buyerReference', buyerReference);

      if (this.createIssueDate) formData.append('issueDate', this.createIssueDate);

      if (this.createDueDate) formData.append('dueDate', this.createDueDate);

      formData.append('lineItems', JSON.stringify(this.mapSupplierLineItemsForSubmit(this.createSupplierLineItems)));

      if (this.createSupplierFile) {
        formData.append('document', this.createSupplierFile);
      }

      this.supplierInvoiceManagerFacade.createInvoice(formData);

      return;
    }

    if (
      !this.createUserId ||
      !this.hasValidLineItems(this.createLineItems) ||
      !isCustomerReferencesFormValid(this.createReferences())
    ) {
      return;
    }

    const customerReferences = customerReferencesFormToInput(this.createReferences());

    this.invoiceManagerFacade.createManualInvoice({
      userId: this.createUserId,
      subscriptionId: this.createSubscriptionId.trim() || undefined,
      lineItems: this.mapLineItemsForSubmit(this.createLineItems),
      note: documentNoteToInput(this.createNote),
      // Empty: the invoice takes the subscription's references.
      ...(hasCustomerReferences(customerReferences) ? { customerReferences } : {}),
    });
  }

  onCreateSupplierFileSelected(files: FileList | null): void {
    const file = files?.[0] ?? null;

    this.createSupplierFile = file;

    if (file) {
      this.supplierInvoiceManagerFacade.parseDocument(file);
    } else {
      this.supplierInvoiceManagerFacade.clearParsePreview();
    }
  }

  openEditSupplierModal(invoice: AdminSupplierInvoiceListItem): void {
    this.editInvoiceId = '';
    this.editSupplierInvoiceId = invoice.id;
    this.editSupplierId = invoice.supplierId;
    this.supplierInvoicesService.getById(invoice.id).subscribe({
      next: (detail) => {
        this.editSupplierId = detail.supplierId || invoice.supplierId;
        this.editDocumentCurrency = detail.currency ?? invoice.currency ?? null;
        this.editSupplierContractNumber = detail.contractNumber ?? '';
        this.editSupplierInvoiceNumber = detail.invoiceNumber ?? '';
        this.editOurOrderReference.set(detail.ourOrderReference ?? '');
        this.editOurOrderDate.set(detail.ourOrderDate?.slice(0, 10) ?? '');
        this.editSupplierBuyerReference.set(detail.buyerReference ?? '');
        this.editSupplierIssueDate = detail.issueDate?.slice(0, 10) ?? '';
        this.editSupplierDueDate = detail.dueDate?.slice(0, 10) ?? '';
        this.editSupplierLineItems =
          detail.lineItems.length > 0
            ? detail.lineItems.map((line) => this.mapSupplierDetailLine(line))
            : [this.emptySupplierLineItem()];
        this.showMutationModal(this.editModalOpen);
      },
    });
  }

  submitEditSupplier(): void {
    if (!this.editSupplierInvoiceId || !this.hasValidSupplierLineItems(this.editSupplierLineItems)) return;

    this.supplierInvoiceManagerFacade.updateInvoice(this.editSupplierInvoiceId, {
      contractNumber: this.editSupplierContractNumber.trim() || null,
      invoiceNumber: this.editSupplierInvoiceNumber.trim() || null,
      ourOrderReference: this.editOurOrderReference()?.trim() || null,
      ourOrderDate: this.editOurOrderReference()?.trim() ? this.editOurOrderDate() || null : null,
      buyerReference: this.editSupplierBuyerReference()?.trim() || null,
      issueDate: this.editSupplierIssueDate || null,
      dueDate: this.editSupplierDueDate || null,
      lineItems: this.mapSupplierLineItemsForSubmit(this.editSupplierLineItems),
    });
  }

  openIssueSupplierModal(invoice: AdminSupplierInvoiceListItem): void {
    this.issueInvoiceId = '';
    this.issueSupplierInvoiceId = invoice.id;
    this.issueSupplierInvoiceNumber = invoice.invoiceNumber ?? '';
    this.issueSupplierIssueDate = invoice.issueDate?.slice(0, 10) ?? '';
    this.issueSupplierDueDate = invoice.dueDate?.slice(0, 10) ?? '';
    this.showMutationModal(this.issueModalOpen);
  }

  submitIssueSupplier(): void {
    if (!this.issueSupplierInvoiceId) return;

    this.supplierInvoiceManagerFacade.issueInvoice(this.issueSupplierInvoiceId, {
      invoiceNumber: this.issueSupplierInvoiceNumber.trim(),
      issueDate: this.issueSupplierIssueDate || undefined,
      dueDate: this.issueSupplierDueDate || undefined,
    });
  }

  openDeleteSupplierModal(invoice: AdminSupplierInvoiceListItem): void {
    this.deleteInvoice = null;
    this.deleteSupplierInvoice = invoice;
    this.showMutationModal(this.deleteModalOpen);
  }

  confirmDeleteSupplier(): void {
    if (!this.deleteSupplierInvoice) return;

    this.supplierInvoiceManagerFacade.deleteInvoice(this.deleteSupplierInvoice.id);
  }

  openSupplierActionModal(action: 'void' | 'markPaid' | 'markUnpaid', invoice: AdminSupplierInvoiceListItem): void {
    this.pendingAction.set(action);
    this.pendingSupplierInvoice.set(invoice);
    this.pendingInvoice.set(null);
    this.actionReason.set('');
    this.actionAmount.set(null);
    this.actionPaidAt.set(action === 'markPaid' ? this.defaultPaidAtLocalInput() : '');
    this.showMutationModal(this.actionConfirmModalOpen);
  }

  confirmSupplierAction(): void {
    const invoice = this.pendingSupplierInvoice();
    const action = this.pendingAction();

    if (!invoice || !action) return;

    const reason = this.actionReason().trim() || undefined;

    if (action === 'void') {
      this.supplierInvoiceManagerFacade.voidInvoice(invoice.id);
    } else if (action === 'markPaid') {
      if (!this.actionAmountValid()) return;

      this.supplierInvoiceManagerFacade.markPaid(invoice.id, {
        reason,
        paidAt: this.toPaidAtIso(this.actionPaidAt()),
        ...this.actionAmountPayload(),
      });
    } else if (action === 'markUnpaid') {
      this.supplierInvoiceManagerFacade.markUnpaid(invoice.id, { reason });
    }
  }

  openSupplierAuditHistory(invoice: AdminSupplierInvoiceListItem): void {
    this.auditInvoiceId.set(null);
    this.supplierAuditInvoiceId.set(invoice.id);
    this.supplierAuditLogs.set([]);
    this.supplierAuditLogsTotal.set(0);
    this.auditPage.set(1);
    this.auditOpenCount.update((count) => count + 1);
    showBillingModal(this.auditHistoryModalOpen);
  }

  /** One page of a supplier invoice's audit log (`GET …/supplier-invoices/:id/audit-logs?limit&offset`). */
  private loadSupplierAuditLogs(invoiceId: string, page: number, pageSize: number): void {
    this.supplierAuditRequest?.unsubscribe();
    this.supplierAuditLogsLoading.set(true);
    this.supplierAuditRequest = this.supplierInvoicesService
      .listAuditLogs(invoiceId, pageSize, (page - 1) * pageSize)
      .subscribe({
        next: (response) => {
          this.supplierAuditLogs.set(response.items);
          this.supplierAuditLogsTotal.set(response.total);
          this.supplierAuditLogsLoading.set(false);
        },
        error: () => {
          this.supplierAuditLogsLoading.set(false);
        },
      });
  }

  downloadSupplierInvoice(invoice: AdminSupplierInvoiceListItem): void {
    if (!invoice.canDownload) return;

    this.downloadPdfBlob(
      this.supplierInvoicesService.downloadDocument(invoice.id),
      `${invoice.invoiceNumber ?? invoice.id}.pdf`,
    );
  }

  canDownloadSupplierInvoice(invoice: AdminSupplierInvoiceListItem): boolean {
    return invoice.canDownload === true;
  }

  canPreviewInvoice(invoice: AdminInvoiceListItem): boolean {
    return !this.isDraft(invoice);
  }

  canPreviewSupplierInvoice(invoice: AdminSupplierInvoiceListItem): boolean {
    return !this.isDraft(invoice);
  }

  openPreview(invoice: AdminInvoiceListItem): void {
    if (!this.canPreviewInvoice(invoice)) return;

    this.previewLoading.set(true);
    this.previewDetail.set(null);
    this.previewInvoice.set(invoice);
    this.previewDownload.set(invoice.canDownload ? () => this.downloadInvoice(invoice) : null);
    this.invoiceManagerFacade.loadSettlements(invoice.id);
    showBillingModal(this.previewInvoiceModalOpen);
    this.adminBillingService
      .getManualInvoiceDetail(invoice.id)
      .pipe(finalize(() => this.previewLoading.set(false)))
      .subscribe({
        next: (detail) => this.previewDetail.set(this.mapCustomerPreview(detail)),
        error: () => this.previewDetail.set(null),
      });
  }

  openSupplierPreview(invoice: AdminSupplierInvoiceListItem): void {
    if (!this.canPreviewSupplierInvoice(invoice)) return;

    this.previewLoading.set(true);
    this.previewDetail.set(null);
    this.previewInvoice.set(null);
    this.previewDownload.set(
      this.canDownloadSupplierInvoice(invoice) ? () => this.downloadSupplierInvoice(invoice) : null,
    );
    showBillingModal(this.previewInvoiceModalOpen);
    this.supplierInvoicesService
      .getById(invoice.id)
      .pipe(finalize(() => this.previewLoading.set(false)))
      .subscribe({
        next: (detail) => this.previewDetail.set(this.mapSupplierPreview(detail)),
        error: () => this.previewDetail.set(null),
      });
  }

  taxOptionsForTarget(target: string) {
    return target === 'createSupplier' || target === 'editSupplier'
      ? this.supplierTaxCategoryOptions()
      : this.taxCategoryOptions();
  }

  isCustomTaxLine(line: InvoiceFormLineItem | SupplierInvoiceFormLineItem): boolean {
    return line.taxCategory === 'custom';
  }

  onTaxCategoryChange(
    line: InvoiceFormLineItem | SupplierInvoiceFormLineItem,
    value: 'standard' | 'reduced' | 'custom',
  ): void {
    line.taxCategory = value;

    if (value !== 'custom') {
      line.taxRate = undefined;
    } else if (line.taxRate == null) {
      line.taxRate = 0;
    }
  }

  onPositionTypeChange(line: InvoiceFormLineItem, positionType: InvoicePositionType): void {
    line.positionType = positionType;

    if (positionType === 'standard') {
      line.inventoryArticleId = null;
    }
  }

  /** Prefills price (when the article has a sales price), an empty description and VAT; clearing keeps input. */
  onPositionArticlePicked(line: InvoiceFormLineItem, article: InventoryArticle | null): void {
    applyInventoryArticlePrefill(line, article);

    if (article && line.taxCategory !== 'custom') {
      line.taxRate = undefined;
    }
  }

  isSupplierTarget(target: string): boolean {
    return target === 'createSupplier' || target === 'editSupplier';
  }

  toggleSupplierLineAccounting(line: SupplierInvoiceFormLineItem): void {
    line.accountingOpen = !line.accountingOpen;
  }

  onSupplierLineCapitalizeChange(line: SupplierInvoiceFormLineItem, capitalize: boolean): void {
    line.capitalizeAsAsset = capitalize;

    if (!capitalize) line.assetUsefulLifeMonths = null;
  }

  /** Purchase lines: the stock article bought; prefills an empty description and a zero price (purchase price). */
  onSupplierLineArticlePicked(line: SupplierInvoiceFormLineItem, article: InventoryArticle | null): void {
    if (!article) return;

    if (!line.description.trim() && article.name?.trim()) line.description = article.name.trim();

    if (
      !Number(line.unitPriceNet) &&
      article.purchasePriceNet != null &&
      Number.isFinite(Number(article.purchasePriceNet))
    ) {
      line.unitPriceNet = Number(article.purchasePriceNet);
    }
  }

  /** Accounting details set on a supplier line (keeps the expandable row open when editing). */
  hasSupplierLineAccounting(line: SupplierInvoiceFormLineItem): boolean {
    return !!(
      line.ledgerAccountNumber?.trim() ||
      line.capitalizeAsAsset ||
      line.inventoryArticleId ||
      line.costCenterId ||
      line.vehicleId
    );
  }

  supplierInvoiceDisplayTitle(invoice: AdminSupplierInvoiceListItem): string {
    if (invoice.invoiceNumber) return invoice.invoiceNumber;

    return getUnnumberedInvoiceLabel();
  }

  supplierInvoiceLabel(invoice: AdminSupplierInvoiceListItem): string {
    return invoice.supplierName?.trim() || invoice.supplierNumber?.trim() || getUnavailableLabel();
  }

  submitEdit(): void {
    if (this.editSupplierInvoiceId) {
      this.submitEditSupplier();

      return;
    }

    if (
      !this.editInvoiceId ||
      !this.hasValidLineItems(this.editLineItems) ||
      !isCustomerReferencesFormValid(this.editReferences())
    ) {
      return;
    }

    this.invoiceManagerFacade.updateManualInvoice(this.editInvoiceId, {
      lineItems: this.mapLineItemsForSubmit(this.editLineItems),
      note: documentNoteToInput(this.editNote),
      customerReferences: customerReferencesFormToInput(this.editReferences()),
    });
  }

  submitIssue(): void {
    if (this.issueSupplierInvoiceId) {
      this.submitIssueSupplier();

      return;
    }

    if (!this.issueInvoiceId) return;

    if (!this.issueHeldForOffer && !isDocumentTermsFormValid(this.issueTermsForm)) return;

    const { paymentDueDays, ...deliveryTerms } = documentTermsFormToInput(this.issueTermsForm);
    const delivery: DeliveryChoice = this.postalAvailable()
      ? this.issueDelivery
      : this.issueNotifyCustomer
        ? 'email'
        : 'none';

    this.invoiceManagerFacade.issueManualInvoice(
      this.issueInvoiceId,
      { dueInDays: paymentDueDays, ...deliveryTerms, notifyCustomer: delivery === 'email' },
      delivery === 'letter',
    );
  }

  confirmDelete(): void {
    if (this.deleteSupplierInvoice) {
      this.confirmDeleteSupplier();

      return;
    }

    if (!this.deleteInvoice) return;

    this.invoiceManagerFacade.deleteManualInvoice(this.deleteInvoice.id);
  }

  openActionModal(action: AdminInvoiceAction, invoice: AdminInvoiceListItem): void {
    this.pendingAction.set(action);
    this.pendingInvoice.set(invoice);
    this.pendingSupplierInvoice.set(null);
    this.actionReason.set('');
    this.actionNote.set('');
    this.actionAmount.set(null);
    this.actionPaidAt.set(this.actionHasDate(action) ? this.defaultPaidAtLocalInput() : '');
    // A credit note for an invoice the customer never received is not sent by default.
    this.actionNotifyCustomer.set(action !== 'void' || Boolean(invoice.sentAt));
    // Credit notes go out the way the invoice did (letter only while a postal provider is configured).
    this.actionVoidDelivery.set(
      !invoice.sentAt ? 'none' : invoice.sentVia === 'letter' && this.postalAvailable() ? 'letter' : 'email',
    );
    this.actionChannel.set('email');
    this.actionSentAt.set(this.todayDateInput());
    this.showMutationModal(this.actionConfirmModalOpen);
  }

  /** Today as `yyyy-mm-dd` in local time (date inputs). */
  todayDateInput(): string {
    const now = new Date();

    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  /** Mark paid records the payment date; write-off and refund their booking date. */
  actionHasDate(action: AdminInvoiceAction | null): boolean {
    return action === 'markPaid' || action === 'writeOff' || action === 'refund';
  }

  /** Mark paid (partial payment), write-off and refund take an optional amount. */
  actionHasAmount(action: AdminInvoiceAction | null): boolean {
    return action === 'markPaid' || action === 'writeOff' || action === 'refund';
  }

  confirmAction(): void {
    this.lastConfirmedAction = this.pendingAction();

    if (this.pendingSupplierInvoice()) {
      this.confirmSupplierAction();

      return;
    }

    const invoice = this.pendingInvoice();
    const action = this.pendingAction();

    if (!invoice || !action) return;

    const reason = this.actionReason().trim() || undefined;

    if (action === 'void') {
      const note = documentNoteToInput(this.actionNote());
      const delivery: DeliveryChoice = this.postalAvailable()
        ? this.actionVoidDelivery()
        : this.actionNotifyCustomer()
          ? 'email'
          : 'none';

      this.invoiceManagerFacade.voidInvoice(
        invoice.id,
        { ...(note ? { note } : {}), notifyCustomer: delivery === 'email' },
        delivery === 'letter',
      );
    } else if (action === 'send') {
      this.invoiceManagerFacade.sendInvoice(invoice.id, this.actionChannel() === 'letter' ? 'letter' : 'email');
    } else if (action === 'sendCreditNote') {
      this.invoiceManagerFacade.sendCreditNote(invoice.id, this.actionChannel() === 'letter' ? 'letter' : 'email');
    } else if (action === 'markSent' || action === 'markCreditNoteSent') {
      this.invoiceManagerFacade.markSent(invoice.id, {
        creditNote: action === 'markCreditNoteSent',
        dto: this.actionSentAt() ? { sentAt: this.actionSentAt() } : {},
      });
    } else if (action === 'markPaid') {
      if (!this.actionAmountValid()) return;

      this.invoiceManagerFacade.markPaid(invoice.id, {
        reason,
        paidAt: this.toPaidAtIso(this.actionPaidAt()),
        ...this.actionAmountPayload(),
      });
    } else if (action === 'writeOff' || action === 'refund') {
      if (!this.actionAmountValid()) return;

      const dto = {
        reason,
        occurredAt: this.toPaidAtIso(this.actionPaidAt()),
        ...this.actionAmountPayload(),
      };

      if (action === 'writeOff') this.invoiceManagerFacade.writeOff(invoice.id, dto);
      else this.invoiceManagerFacade.refund(invoice.id, dto);
    } else {
      this.invoiceManagerFacade.markUnpaid(invoice.id, { reason });
    }
  }

  /** `{ amount }` when a (partial) amount was entered, `{}` for the full balance. */
  private actionAmountPayload(): { amount?: number } {
    const amount = this.actionAmount();

    if (amount == null || (amount as unknown) === '') return {};

    const value = Math.round(Number(amount) * 100) / 100;

    return Number.isFinite(value) && value > 0 ? { amount: value } : {};
  }

  /** Customer credit of an invoice (negative balance due), `0` when none. */
  customerCredit(invoice: Pick<AdminInvoiceListItem, 'balance'> | null | undefined): number {
    const balance = Number(invoice?.balance ?? 0);

    return Number.isFinite(balance) && balance < 0 ? Math.abs(balance) : 0;
  }

  /** Journal bookings of a customer invoice (accounting module). */
  bookingsQueryParams(invoice: Pick<AdminInvoiceListItem, 'id'>): Record<string, string> {
    return { linkType: 'invoice', targetId: invoice.id };
  }

  settlementTypeLabel(settlement: InvoiceSettlementResponse): string {
    return getInvoiceSettlementTypeLabel(settlement.type);
  }

  settlementSourceLabel(settlement: InvoiceSettlementResponse): string {
    return getInvoiceSettlementSourceLabel(settlement.source);
  }

  /** Signed amount: reducing settlements (payment, credit, write-off) read negative, increasing ones positive. */
  settlementAmount(settlement: InvoiceSettlementResponse): string {
    const amount = Math.abs(Number(settlement.amount) || 0);
    const formatted = formatBillingMoney(amount, settlement.currency);

    return isBalanceIncreasingSettlement(settlement.type) ? `+${formatted}` : `\u2212${formatted}`;
  }

  /** Structured e-invoice XML (format snapshotted on the invoice). */
  downloadEinvoice(invoice: AdminInvoiceListItem): void {
    if (!invoice.canDownload) return;

    this.downloadPdfBlob(
      this.adminBillingService.downloadInvoiceEinvoice(invoice.id),
      `${invoice.invoiceNumber ?? invoice.id}.xml`,
    );
  }

  openAuditHistory(invoice: AdminInvoiceListItem): void {
    this.supplierAuditInvoiceId.set(null);
    this.auditInvoiceId.set(invoice.id);
    this.auditPage.set(1);
    this.auditOpenCount.update((count) => count + 1);
    showBillingModal(this.auditHistoryModalOpen);
  }

  downloadInvoice(invoice: AdminInvoiceListItem): void {
    if (!invoice.canDownload) return;

    this.downloadPdfBlob(
      this.adminBillingService.downloadInvoicePdf(invoice.id),
      `${invoice.invoiceNumber ?? invoice.id}.pdf`,
    );
  }

  downloadVoidDocument(invoice: AdminInvoiceListItem): void {
    if (!invoice.canDownloadVoidDocument) return;

    this.downloadPdfBlob(
      this.adminBillingService.downloadVoidDocumentPdf(invoice.id),
      `${invoice.voidDocumentNumber ?? `${invoice.invoiceNumber ?? invoice.id}-void`}.pdf`,
    );
  }

  downloadEffortReport(invoice: AdminInvoiceListItem): void {
    if (!invoice.canDownloadEffortReport) return;

    this.downloadPdfBlob(
      this.adminBillingService.downloadEffortReportPdf(invoice.id),
      `effort-report-${invoice.invoiceNumber ?? invoice.id}.pdf`,
    );
  }

  addLineItem(target: 'create' | 'edit' | 'createSupplier' | 'editSupplier'): void {
    if (target === 'create') {
      this.createLineItems = [...this.createLineItems, this.emptyLineItem()];
    } else if (target === 'createSupplier') {
      this.createSupplierLineItems = [...this.createSupplierLineItems, this.emptySupplierLineItem()];
    } else if (target === 'editSupplier') {
      this.editSupplierLineItems = [...this.editSupplierLineItems, this.emptySupplierLineItem()];
    } else {
      this.editLineItems = [...this.editLineItems, this.emptyLineItem()];
    }
  }

  removeLineItem(target: 'create' | 'edit' | 'createSupplier' | 'editSupplier', index: number): void {
    if (target === 'create' && this.createLineItems.length > 1) {
      this.createLineItems = this.createLineItems.filter((_, i) => i !== index);
    }

    if (target === 'createSupplier' && this.createSupplierLineItems.length > 1) {
      this.createSupplierLineItems = this.createSupplierLineItems.filter((_, i) => i !== index);
    }

    if (target === 'editSupplier' && this.editSupplierLineItems.length > 1) {
      this.editSupplierLineItems = this.editSupplierLineItems.filter((_, i) => i !== index);
    }

    if (target === 'edit' && this.editLineItems.length > 1) {
      this.editLineItems = this.editLineItems.filter((_, i) => i !== index);
    }
  }

  isDraft(invoice: Pick<AdminInvoiceListItem, 'status'> | Pick<AdminSupplierInvoiceListItem, 'status'>): boolean {
    return invoice.status === 'draft';
  }

  canMarkPaid(invoice: Pick<AdminInvoiceListItem, 'status'> | Pick<AdminSupplierInvoiceListItem, 'status'>): boolean {
    return ['issued', 'partially_paid', 'overdue'].includes(invoice.status ?? '');
  }

  /** Mark unpaid reverses all cash received (paid or partially paid). */
  canMarkUnpaid(invoice: Pick<AdminInvoiceListItem, 'status'> | Pick<AdminSupplierInvoiceListItem, 'status'>): boolean {
    return invoice.status === 'paid' || invoice.status === 'partially_paid';
  }

  canVoid(invoice: Pick<AdminInvoiceListItem, 'status'> | Pick<AdminSupplierInvoiceListItem, 'status'>): boolean {
    return !['void', 'paid', 'draft', 'credited', 'written_off'].includes(invoice.status ?? '');
  }

  /** Write off the open balance as uncollectible (customer invoices with something left to pay). */
  canWriteOff(invoice: Pick<AdminInvoiceListItem, 'status' | 'balance'>): boolean {
    return this.canMarkPaid(invoice) && !(Number(invoice.balance ?? 1) <= 0);
  }

  /** Refund a customer credit: only when the balance due is negative. */
  canRefund(invoice: Pick<AdminInvoiceListItem, 'status' | 'balance'>): boolean {
    return !this.isDraft(invoice) && this.customerCredit(invoice) > 0;
  }

  onInvoiceAction(inv: AdminInvoiceListItem, action: string): void {
    if (action === 'edit') this.openEditModal(inv);
    else if (action === 'issue') this.openIssueModal(inv);
    else if (action === 'delete') this.openDeleteModal(inv);
    else if (action === 'preview') this.openPreview(inv);
    else if (action === 'send') this.openActionModal('send', inv);
    else if (action === 'send-credit-note') this.openActionModal('sendCreditNote', inv);
    else if (action === 'mark-sent') this.openActionModal('markSent', inv);
    else if (action === 'mark-credit-note-sent') this.openActionModal('markCreditNoteSent', inv);
    else if (
      action === 'void' ||
      action === 'markPaid' ||
      action === 'markUnpaid' ||
      action === 'writeOff' ||
      action === 'refund'
    )
      this.openActionModal(action, inv);
    else if (action === 'download') this.downloadInvoice(inv);
    else if (action === 'download-einvoice') this.downloadEinvoice(inv);
    else if (action === 'download-void') this.downloadVoidDocument(inv);
    else if (action === 'download-time') this.downloadEffortReport(inv);
    else if (action === 'history') this.openAuditHistory(inv);
    else if (action === 'dunning') this.openDunning(inv);
    else if (action === 'copy-id') fpcCopyText(inv.id);
  }

  /** Invoices with a dunning case, or overdue ones (a first notice can be issued early). */
  hasDunning(inv: AdminInvoiceListItem): boolean {
    return !!inv.dunningStatus || inv.status === 'overdue';
  }

  openDunning(inv: AdminInvoiceListItem): void {
    this.dunningInvoice.set(inv);
    showBillingModal(this.dunningModalOpen);
  }

  onSupplierInvoiceAction(inv: AdminSupplierInvoiceListItem, action: string): void {
    if (action === 'edit') this.openEditSupplierModal(inv);
    else if (action === 'issue') this.openIssueSupplierModal(inv);
    else if (action === 'delete') this.openDeleteSupplierModal(inv);
    else if (action === 'preview') this.openSupplierPreview(inv);
    else if (action === 'void' || action === 'markPaid' || action === 'markUnpaid')
      this.openSupplierActionModal(action, inv);
    else if (action === 'download') this.downloadSupplierInvoice(inv);
    else if (action === 'history') this.openSupplierAuditHistory(inv);
    else if (action === 'copy-id') fpcCopyText(inv.id);
  }

  /** Selected customer invoices a bulk action applies to (same rules as the row menu). */
  invoiceBulkTargets(action: 'markPaid' | 'void' | 'delete'): AdminInvoiceListItem[] {
    const ids = new Set(this.selectedInvoices());

    return this.invoices().filter(
      (inv) =>
        ids.has(inv.id) &&
        (action === 'delete'
          ? this.isDraft(inv) && !inv.heldForOffer
          : !this.isDraft(inv) && (action === 'void' ? this.canVoid(inv) : this.canMarkPaid(inv))),
    );
  }

  supplierBulkTargets(action: 'markPaid' | 'delete'): AdminSupplierInvoiceListItem[] {
    const ids = new Set(this.selectedSupplierInvoices());

    return this.supplierInvoices().filter(
      (inv) =>
        ids.has(inv.id) && (action === 'delete' ? this.isDraft(inv) : !this.isDraft(inv) && this.canMarkPaid(inv)),
    );
  }

  /** Bulk on customer invoices: one call per invoice (mark-paid / void / delete draft), per-item result. */
  async runInvoiceBulk(action: 'markPaid' | 'void' | 'delete'): Promise<void> {
    const targets = this.invoiceBulkTargets(action);

    if (targets.length === 0) return;

    const result = await fpcRunBulk(targets, (inv) =>
      firstValueFrom<unknown>(
        action === 'markPaid'
          ? this.adminBillingService.markPaid(inv.id, {})
          : action === 'void'
            ? this.adminBillingService.voidInvoice(inv.id, { notifyCustomer: this.bulkVoidNotifyCustomer })
            : this.adminBillingService.deleteManualInvoice(inv.id),
      ),
    );

    this.notify.result(dbBulkSummary(result, (inv) => this.invoiceDisplayTitle(inv)));
    this.selectedInvoices.set([]);
    this.invoicePaging.reload();
  }

  /** Bulk on supplier invoices: one call per invoice (mark-paid / delete draft), per-item result. */
  async runSupplierBulk(action: 'markPaid' | 'delete'): Promise<void> {
    const targets = this.supplierBulkTargets(action);

    if (targets.length === 0) return;

    const result = await fpcRunBulk(targets, (inv) =>
      firstValueFrom<unknown>(
        action === 'markPaid'
          ? this.supplierInvoicesService.markPaid(inv.id, {})
          : this.supplierInvoicesService.delete(inv.id),
      ),
    );

    this.notify.result(dbBulkSummary(result, (inv) => this.supplierInvoiceDisplayTitle(inv)));
    this.selectedSupplierInvoices.set([]);
    this.supplierInvoicePaging.reload();
  }

  /** Opens the bulk confirm dialog; the credit-note email of a bulk void defaults to on. */
  openBulkConfirm(action: 'void' | 'delete' | 'supplier-delete'): void {
    this.bulkVoidNotifyCustomer = true;
    this.pendingBulk.set(action);
  }

  confirmPendingBulk(): void {
    const pending = this.pendingBulk();

    this.pendingBulk.set(null);

    if (pending === 'void' || pending === 'delete') void this.runInvoiceBulk(pending);
    else if (pending === 'supplier-delete') void this.runSupplierBulk('delete');
  }

  auditTime(log: BillingAuditLogResponse): string {
    return log.createdAt;
  }

  taxItems(detail: Parameters<typeof invoiceTaxItems>[0]): FpcKeyValueItem[] {
    return invoiceTaxItems(detail, this.locale);
  }

  summaryItems(detail: Parameters<typeof invoiceSummaryItems>[0]): FpcKeyValueItem[] {
    return invoiceSummaryItems(detail, this.locale);
  }

  formatDate(value?: string | Date): string {
    if (!value) return '-';

    return formatBillingDate(value, '-');
  }

  invoiceDisplayTitle(invoice: AdminInvoiceListItem): string {
    if (invoice.invoiceNumber) return invoice.invoiceNumber;

    return getUnnumberedInvoiceLabel();
  }

  invoiceUserLabel(invoice: AdminInvoiceListItem): string {
    const email = invoice.userEmail?.trim();

    if (email) return email;

    return getUnavailableLabel();
  }

  invoiceStatusLabel(status: string | null | undefined): string {
    return getInvoiceStatusLabel(status);
  }

  invoiceStatusBadgeTone(status: string | null | undefined): FpcBadgeTone {
    return getInvoiceStatusBadgeTone(status);
  }

  mobilePanelLabel(panel: AdminBillingMobilePanel): string {
    switch (panel) {
      case 'overview':
        return $localize`:@@featureAdminBilling-mobilePanelOverview:Dashboard`;
      case 'invoices':
        return $localize`:@@featureAdminBilling-mobilePanelInvoices:Invoices`;
    }
  }

  private refreshDashboard(): void {
    if (this.billingPerspective() === 'supplier') {
      this.loadSupplierDashboard();

      return;
    }

    if (!this.embedded()) this.adminBillingFacade.loadSummary();

    this.invoicePaging.reload();
  }

  private loadSupplierDashboard(): void {
    // Embedded: the invoices lane only (no supplier filter options or statistics).
    if (!this.embedded()) {
      this.loadSupplierFilterOptions();
      this.loadSupplierStatistics();
    }

    this.supplierInvoicePaging.reload();
  }

  private reloadActiveStatistics(): void {
    if (this.billingPerspective() === 'supplier') {
      this.loadSupplierStatistics();

      return;
    }

    this.loadStatistics();
  }

  private loadSupplierStatistics(): void {
    this.supplierInvoiceManagerFacade.loadSummary({
      from: this.fromDate(),
      to: this.toDate(),
      groupBy: this.groupBy(),
      supplierId: this.selectedSupplierId() ?? undefined,
    });
  }

  private loadSupplierFilterOptions(): void {
    this.supplierProfilesService.list({ limit: 200, offset: 0 }).subscribe({
      next: (response) => this.supplierFilterOptions.set(response.items),
      error: () => this.supplierFilterOptions.set([]),
    });
  }

  private loadStatistics(): void {
    const params = {
      from: this.fromDate(),
      to: this.toDate(),
      groupBy: this.groupBy(),
      userId: this.selectedUserId() ?? undefined,
    };

    this.adminBillingFacade.loadStatisticsSummary(params);
    this.adminBillingFacade.loadStatisticsByProduct(params);
    this.adminBillingFacade.loadStatisticsByCountry(params);
    this.adminBillingFacade.loadStatisticsDunning(params);
  }

  private setDefaultDates(force = true): void {
    const to = new Date();
    const from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));

    from.setUTCDate(from.getUTCDate() - 30);
    const defaults = { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };

    this.defaultDates.set(defaults);

    if (!force && this.fromDate() && this.toDate()) return;

    this.toDate.set(defaults.to);
    this.fromDate.set(defaults.from);
  }

  private restoreFilters(): void {
    try {
      const raw = localStorage.getItem(FILTERS_STORAGE_KEY);

      if (!raw) return;

      const stored = JSON.parse(raw) as AdminBillingFiltersStorage;

      if (stored.fromDate) this.fromDate.set(stored.fromDate);

      if (stored.toDate) this.toDate.set(stored.toDate);

      if (stored.groupBy) this.groupBy.set(stored.groupBy);

      if (stored.userId !== undefined) this.selectedUserId.set(stored.userId);

      if (stored.supplierId !== undefined) this.selectedSupplierId.set(stored.supplierId);

      if (stored.filtersCollapsed !== undefined) this.filtersCollapsed.set(stored.filtersCollapsed);
    } catch {
      // ignore invalid storage
    }
  }

  private persistFilters(): void {
    const payload: AdminBillingFiltersStorage = {
      fromDate: this.fromDate(),
      toDate: this.toDate(),
      groupBy: this.groupBy(),
      userId: this.selectedUserId(),
      supplierId: this.selectedSupplierId(),
      filtersCollapsed: this.filtersCollapsed(),
    };

    localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(payload));
  }

  lineTitle(lineIndex: number): string {
    return $localize`:@@featureAdminOffers-lineTitle:Line ${lineIndex + 1}:position:`;
  }

  lineItemSummary(line: InvoiceFormLineItem | SupplierInvoiceFormLineItem): PricingTotalsSummary | null {
    const totals = this.computeLineItemTotals(line);

    if (!totals) {
      return null;
    }

    return buildPricingTotalsSummary({
      net: totals.net,
      tax: totals.tax,
      taxRate: totals.taxRate,
      gross: totals.gross,
    });
  }

  draftTotalsSummary(items: Array<InvoiceFormLineItem | SupplierInvoiceFormLineItem>): PricingTotalsSummary | null {
    return aggregatePricingTotalsSummaries(items.map((item) => this.lineItemSummary(item)));
  }

  private emptyLineItem(): InvoiceFormLineItem {
    return {
      description: '',
      quantity: 1,
      unitPriceNet: 0,
      taxCategory: 'standard',
      positionType: 'standard',
      inventoryArticleId: null,
    };
  }

  private emptySupplierLineItem(): SupplierInvoiceFormLineItem {
    return { description: '', quantity: 1, unitPriceNet: 0, taxCategory: 'standard' };
  }

  private hasValidLineItems(items: InvoiceFormLineItem[]): boolean {
    return items.every(
      (item) =>
        item.description.trim().length > 0 &&
        item.quantity > 0 &&
        item.unitPriceNet >= 0 &&
        hasValidInventoryPosition(item),
    );
  }

  private hasValidSupplierLineItems(items: SupplierInvoiceFormLineItem[]): boolean {
    return items.every((item) => {
      if (!item.description.trim() || item.quantity <= 0 || item.unitPriceNet < 0) {
        return false;
      }

      if (item.taxCategory === 'custom') {
        if (!(item.taxRate != null && Number.isFinite(Number(item.taxRate)) && Number(item.taxRate) >= 0)) {
          return false;
        }
      }

      if (
        item.capitalizeAsAsset &&
        item.assetUsefulLifeMonths != null &&
        (item.assetUsefulLifeMonths as unknown) !== ''
      ) {
        const months = Number(item.assetUsefulLifeMonths);

        return Number.isInteger(months) && months >= 1;
      }

      return true;
    });
  }

  private mapLineItemsForSubmit(items: InvoiceFormLineItem[]): ManualInvoiceLineItemDto[] {
    return items.map((item) => ({
      description: item.description.trim(),
      quantity: Number(item.quantity),
      unitPriceNet: Number(item.unitPriceNet),
      taxCategory: item.taxCategory === 'custom' ? 'standard' : (item.taxCategory ?? 'standard'),
      ...inventoryPositionPayload(item),
      ...(item.costCenterId ? { costCenterId: item.costCenterId } : {}),
    }));
  }

  private mapSupplierLineItemsForSubmit(items: SupplierInvoiceFormLineItem[]): SupplierInvoiceLineItemDto[] {
    return items.map((item) => ({
      description: item.description.trim(),
      quantity: Number(item.quantity),
      unitPriceNet: Number(item.unitPriceNet),
      taxCategory: item.taxCategory ?? 'standard',
      taxRate: item.taxCategory === 'custom' ? Number(item.taxRate ?? 0) : undefined,
      ...this.supplierLineAccountingPayload(item),
    }));
  }

  /** Account assignment, asset capitalization and stock article of a purchase line; only the fields that are set. */
  private supplierLineAccountingPayload(
    item: SupplierInvoiceFormLineItem,
  ): Pick<
    SupplierInvoiceLineItemDto,
    | 'ledgerAccountNumber'
    | 'capitalizeAsAsset'
    | 'assetUsefulLifeMonths'
    | 'inventoryArticleId'
    | 'costCenterId'
    | 'vehicleId'
  > {
    const payload: Pick<
      SupplierInvoiceLineItemDto,
      | 'ledgerAccountNumber'
      | 'capitalizeAsAsset'
      | 'assetUsefulLifeMonths'
      | 'inventoryArticleId'
      | 'costCenterId'
      | 'vehicleId'
    > = {};

    if (item.inventoryArticleId) payload.inventoryArticleId = item.inventoryArticleId;

    if (item.costCenterId) payload.costCenterId = item.costCenterId;

    if (item.vehicleId) payload.vehicleId = item.vehicleId;

    if (!this.accountingEnabled()) return payload;

    const account = item.ledgerAccountNumber?.trim();

    if (account) payload.ledgerAccountNumber = account;

    if (item.capitalizeAsAsset) {
      payload.capitalizeAsAsset = true;

      const months = Number(item.assetUsefulLifeMonths);

      if (item.assetUsefulLifeMonths != null && (item.assetUsefulLifeMonths as unknown) !== '' && months >= 1) {
        payload.assetUsefulLifeMonths = Math.round(months);
      }
    }

    return payload;
  }

  private mapParsedSupplierLine(line: {
    description: string;
    quantity: number;
    unitPriceNet: number;
    taxRate?: number;
  }): SupplierInvoiceFormLineItem {
    const rates = this.taxRates();
    const taxRate = line.taxRate;

    if (taxRate == null || !Number.isFinite(taxRate)) {
      return {
        description: line.description,
        quantity: line.quantity,
        unitPriceNet: line.unitPriceNet,
        taxCategory: 'standard',
      };
    }

    if (Math.abs(taxRate - rates.standard) < 0.001) {
      return {
        description: line.description,
        quantity: line.quantity,
        unitPriceNet: line.unitPriceNet,
        taxCategory: 'standard',
      };
    }

    if (Math.abs(taxRate - rates.reduced) < 0.001) {
      return {
        description: line.description,
        quantity: line.quantity,
        unitPriceNet: line.unitPriceNet,
        taxCategory: 'reduced',
      };
    }

    return {
      description: line.description,
      quantity: line.quantity,
      unitPriceNet: line.unitPriceNet,
      taxCategory: 'custom',
      taxRate,
    };
  }

  private mapSupplierDetailLine(line: {
    description: string;
    quantity: number;
    unitPriceNet: number;
    taxCategory: string;
    taxRate: number;
    ledgerAccountNumber?: string | null;
    capitalizeAsAsset?: boolean;
    assetUsefulLifeMonths?: number | null;
    inventoryArticleId?: string | null;
    costCenterId?: string | null;
    vehicleId?: string | null;
  }): SupplierInvoiceFormLineItem {
    const category = line.taxCategory === 'reduced' || line.taxCategory === 'custom' ? line.taxCategory : 'standard';
    const mapped: SupplierInvoiceFormLineItem = {
      description: line.description,
      quantity: line.quantity,
      unitPriceNet: line.unitPriceNet,
      taxCategory: category,
      ...(category === 'custom' ? { taxRate: line.taxRate } : {}),
      ...(line.ledgerAccountNumber ? { ledgerAccountNumber: line.ledgerAccountNumber } : {}),
      ...(line.capitalizeAsAsset
        ? { capitalizeAsAsset: true, assetUsefulLifeMonths: line.assetUsefulLifeMonths ?? null }
        : {}),
      ...(line.inventoryArticleId ? { inventoryArticleId: line.inventoryArticleId } : {}),
      ...(line.costCenterId ? { costCenterId: line.costCenterId } : {}),
      ...(line.vehicleId ? { vehicleId: line.vehicleId } : {}),
    };

    mapped.accountingOpen = this.hasSupplierLineAccounting(mapped);

    return mapped;
  }

  private computeLineItemTotals(
    line: InvoiceFormLineItem | SupplierInvoiceFormLineItem,
  ): { net: number; tax: number; gross: number; taxRate: number } | null {
    const quantity = Number(line.quantity);
    const unitPriceNet = Number(line.unitPriceNet);

    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPriceNet) || unitPriceNet < 0) {
      return null;
    }

    const taxRate =
      line.taxCategory === 'custom'
        ? Number(line.taxRate ?? 0)
        : rateForTaxCategory(this.taxRates(), line.taxCategory === 'reduced' ? 'reduced' : 'standard');

    if (!Number.isFinite(taxRate) || taxRate < 0) {
      return null;
    }

    return computeLineTotalsFromRate(quantity, unitPriceNet, taxRate);
  }

  private refreshTaxRates(userId?: string): void {
    this.adminBillingService
      .previewTax(userId ? { userId } : {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => this.taxRates.set(preview.rates),
        error: () => undefined,
      });
  }

  private resetCreateForm(): void {
    this.createUserId = '';
    this.createSubscriptionId = '';
    this.createSupplierId = '';
    this.createContractNumber = '';
    this.createInvoiceNumber = '';
    this.createOurOrderReference.set('');
    this.createOurOrderDate.set('');
    this.createSupplierBuyerReference.set('');
    this.createIssueDate = '';
    this.createDueDate = '';
    this.createSupplierFile = null;
    this.createLineItems = [this.emptyLineItem()];
    this.createNote = '';
    this.createReferences.set(emptyCustomerReferencesForm());
    this.createSupplierLineItems = [this.emptySupplierLineItem()];
    this.supplierInvoiceManagerFacade.clearParsePreview();
    this.createInvoiceSubscriptions.set([]);
    this.createInvoiceSubscriptionsLoading.set(false);
    this.createInvoiceSubscriptionsRequest?.unsubscribe();
    this.createInvoiceSubscriptionsRequest = undefined;
  }

  private loadCreateInvoiceSubscriptions(userId: string): void {
    this.createInvoiceSubscriptionsRequest?.unsubscribe();

    if (!userId) {
      this.createInvoiceSubscriptions.set([]);
      this.createInvoiceSubscriptionsLoading.set(false);

      return;
    }

    this.createInvoiceSubscriptionsLoading.set(true);
    this.createInvoiceSubscriptionsRequest = this.adminBillingService
      .listUserSubscriptions(userId, { limit: 100 })
      .pipe(finalize(() => this.createInvoiceSubscriptionsLoading.set(false)))
      .subscribe({
        next: (subscriptions) => this.createInvoiceSubscriptions.set(subscriptions),
        error: () => this.createInvoiceSubscriptions.set([]),
      });
  }

  private resetEditForm(): void {
    this.editInvoiceId = '';
    this.editLineItems = [this.emptyLineItem()];
    this.editNote = '';
    this.editReferences.set(emptyCustomerReferencesForm());
  }

  private registerModalCloseWatchers(): void {
    const refreshDashboard = (): void => {
      this.refreshDashboard();
    };

    watchBillingMutationModalClose({
      loading$: this.invoicesCreating$,
      error$: this.invoiceManagerFacade.mutationError$,
      open: this.createModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.resetCreateForm();
        refreshDashboard();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.supplierInvoicesCreating$,
      error$: this.supplierInvoiceManagerFacade.mutationError$,
      open: this.createModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.resetCreateForm();
        refreshDashboard();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.invoicesUpdating$,
      error$: this.invoiceManagerFacade.mutationError$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.resetEditForm();
        refreshDashboard();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.supplierInvoicesUpdating$,
      error$: this.supplierInvoiceManagerFacade.mutationError$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.editSupplierInvoiceId = '';
        this.editSupplierLineItems = [this.emptySupplierLineItem()];
        refreshDashboard();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.invoicesIssuing$,
      error$: this.invoiceManagerFacade.mutationError$,
      open: this.issueModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.issueInvoiceId = '';
        refreshDashboard();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.supplierInvoicesIssuing$,
      error$: this.supplierInvoiceManagerFacade.mutationError$,
      open: this.issueModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.issueSupplierInvoiceId = '';
        refreshDashboard();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.invoicesDeleting$,
      error$: this.invoiceManagerFacade.mutationError$,
      open: this.deleteModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.deleteInvoice = null;
        refreshDashboard();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.supplierInvoicesDeleting$,
      error$: this.supplierInvoiceManagerFacade.mutationError$,
      open: this.deleteModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.deleteSupplierInvoice = null;
        refreshDashboard();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.actionLoading$,
      error$: this.actionError$,
      open: this.actionConfirmModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.pendingAction.set(null);
        this.pendingInvoice.set(null);
        this.pendingSupplierInvoice.set(null);
        this.actionReason.set('');
        this.actionAmount.set(null);
        this.actionPaidAt.set('');
        refreshDashboard();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.supplierActionLoading$,
      error$: this.supplierMutationError$,
      open: this.actionConfirmModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.pendingAction.set(null);
        this.pendingInvoice.set(null);
        this.pendingSupplierInvoice.set(null);
        this.actionReason.set('');
        this.actionAmount.set(null);
        this.actionPaidAt.set('');
        refreshDashboard();
      },
    });
    this.registerMutationFeedback();
  }

  /**
   * Success toasts after a dialog closed, and error toasts for a mutation that failed after its dialog was closed
   * (while the dialog is open its error is shown inline).
   */
  private registerMutationFeedback(): void {
    const feedback = (
      loading$: Observable<boolean>,
      error$: Observable<string | null>,
      open: () => boolean,
      success: () => string | null,
    ): void =>
      watchMutationFeedback({
        loading$,
        error$,
        notify: this.notify,
        destroyRef: this.destroyRef,
        inline: open,
        success,
      });
    const created = () => $localize`:@@featureAdminBilling-toastInvoiceCreated:Invoice created.`;
    const saved = () => $localize`:@@featureAdminBilling-toastInvoiceSaved:Invoice saved.`;
    const issued = () => $localize`:@@featureAdminBilling-toastInvoiceIssued:Invoice issued.`;
    const deleted = () => $localize`:@@featureAdminBilling-toastDraftDeleted:Draft invoice deleted.`;
    const action = () => this.actionSuccessMessage(this.lastConfirmedAction);
    const invoiceError$ = this.invoiceManagerFacade.mutationError$;
    const supplierError$ = this.supplierInvoiceManagerFacade.mutationError$;

    feedback(this.invoicesCreating$, invoiceError$, () => this.createModalOpen(), created);
    feedback(this.supplierInvoicesCreating$, supplierError$, () => this.createModalOpen(), created);
    feedback(this.invoicesUpdating$, invoiceError$, () => this.editModalOpen(), saved);
    feedback(this.supplierInvoicesUpdating$, supplierError$, () => this.editModalOpen(), saved);
    feedback(this.invoicesIssuing$, invoiceError$, () => this.issueModalOpen(), issued);
    feedback(this.supplierInvoicesIssuing$, supplierError$, () => this.issueModalOpen(), issued);
    feedback(this.invoicesDeleting$, invoiceError$, () => this.deleteModalOpen(), deleted);
    feedback(this.supplierInvoicesDeleting$, supplierError$, () => this.deleteModalOpen(), deleted);
    feedback(this.actionLoading$, invoiceError$, () => this.actionConfirmModalOpen(), action);
    feedback(this.supplierActionLoading$, supplierError$, () => this.actionConfirmModalOpen(), action);
  }

  /** The action confirmed last (named in its success toast). */
  private lastConfirmedAction: AdminInvoiceAction | null = null;

  /** Success toast text of an invoice action from the confirm dialog. */
  actionSuccessMessage(action: AdminInvoiceAction | null): string | null {
    switch (action) {
      case 'void':
        return $localize`:@@featureAdminBilling-toastVoided:Invoice voided.`;
      case 'send':
        return $localize`:@@featureAdminBilling-toastSent:Invoice sent.`;
      case 'sendCreditNote':
        return $localize`:@@featureAdminBilling-toastCreditNoteSent:Credit note sent.`;
      case 'markSent':
      case 'markCreditNoteSent':
        return $localize`:@@featureAdminBilling-toastMarkedSent:Marked as sent.`;
      case 'markPaid':
        return $localize`:@@featureAdminBilling-toastMarkedPaid:Invoice marked as paid.`;
      case 'markUnpaid':
        return $localize`:@@featureAdminBilling-toastMarkedUnpaid:Invoice marked as unpaid.`;
      case 'writeOff':
        return $localize`:@@featureAdminBilling-toastWrittenOff:Write-off recorded.`;
      case 'refund':
        return $localize`:@@featureAdminBilling-toastRefunded:Refund recorded.`;
      default:
        return null;
    }
  }

  /** Opens a dialog that starts a mutation, without the failure of an earlier one. */
  private showMutationModal(open: WritableSignal<boolean>): void {
    this.invoiceManagerFacade.clearMutationError();
    this.supplierInvoiceManagerFacade.clearMutationError();
    showBillingModal(open);
  }

  private defaultPaidAtLocalInput(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');

    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  private toPaidAtIso(localValue: string): string {
    const trimmed = localValue.trim();

    if (!trimmed) {
      return new Date().toISOString();
    }

    const parsed = new Date(trimmed);

    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
  }

  private downloadPdfBlob(source: Observable<Blob>, filename: string): void {
    source.subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');

        anchor.href = url;
        anchor.download = filename;
        anchor.click();
        URL.revokeObjectURL(url);
      },
      error: (error: unknown) => this.notify.error(billingDownloadErrorMessage(error)),
    });
  }

  private buildSeriesChart(series: BillingStatisticsSeriesPoint[], seriesLabel?: string, currency?: string) {
    const filled = fillPeriodSeriesPoints(series, this.fromDate(), this.toDate(), this.groupBy(), (period) => ({
      period,
      totalGross: 0,
    }));

    if (filled.length === 0) {
      return null;
    }

    const seriesName = seriesLabel ?? $localize`:@@featureAdminBilling-chartTurnoverSeries:Turnover`;

    return {
      series: [{ name: seriesName, data: filled.map((p) => p.totalGross) }] as ApexAxisChartSeries,
      chart: fpcChart('area', 240) as ApexChart,
      colors: [fpcChartColor(0)],
      stroke: FPC_CHART_LINE_STROKE as ApexStroke,
      fill: FPC_CHART_AREA_FILL as ApexFill,
      dataLabels: { enabled: false } as ApexDataLabels,
      // DB-17: thinned unrotated date ticks, compact currency ticks (`€25K`).
      xaxis: billingChartTimeAxis(filled.map((p) => this.formatChartPeriodLabel(p.period))) as ApexXAxis,
      yaxis: fpcChartValueAxis((value) => formatBillingMoney(value, currency, { compact: true })) as ApexYAxis,
      grid: FPC_CHART_GRID,
      responsive: BILLING_CHART_RESPONSIVE,
    };
  }

  /** Format YYYY-MM-DD period keys in UTC so chart labels match calendar issue/issued dates. */
  private formatChartPeriodLabel(period: string): string {
    // Short axis labels (DB-17 a): the year sits in the range filter; days / weeks read "Oct 29".
    const format = this.groupBy() === 'month' ? 'MMM y' : 'MMM d';

    return this.datePipe.transform(`${period}T12:00:00.000Z`, format, 'UTC') ?? period;
  }

  /** Four money series (interest, charges, recovered and written off by collection) in the turnover chart style. */
  private buildDunningSeriesChart(series: BillingDunningStatisticsSeriesPoint[], currency?: string) {
    const filled = fillPeriodSeriesPoints(series, this.fromDate(), this.toDate(), this.groupBy(), (period) => ({
      period,
      interestCollected: 0,
      chargesCollected: 0,
      collectionRecovered: 0,
      collectionWrittenOff: 0,
    }));

    if (filled.length === 0) {
      return null;
    }

    const lines: Array<{ name: string; value: (point: BillingDunningStatisticsSeriesPoint) => number }> = [
      {
        name: $localize`:@@featureAdminBilling-chartDunningInterest:Default interest collected`,
        value: (p) => p.interestCollected,
      },
      {
        name: $localize`:@@featureAdminBilling-chartDunningCharges:Dunning charges collected`,
        value: (p) => p.chargesCollected,
      },
      {
        name: $localize`:@@featureAdminBilling-chartDunningRecovered:Recovered by collection`,
        value: (p) => p.collectionRecovered,
      },
      {
        name: $localize`:@@featureAdminBilling-chartDunningWrittenOff:Written off after collection`,
        value: (p) => p.collectionWrittenOff,
      },
    ];

    return {
      series: lines.map((line) => ({ name: line.name, data: filled.map(line.value) })) as ApexAxisChartSeries,
      chart: fpcChart('area', 240) as ApexChart,
      colors: fpcChartCategorical(lines.length, this.themeService.isDarkMode()),
      stroke: FPC_CHART_LINE_STROKE as ApexStroke,
      fill: FPC_CHART_AREA_FILL as ApexFill,
      dataLabels: { enabled: false } as ApexDataLabels,
      xaxis: billingChartTimeAxis(filled.map((p) => this.formatChartPeriodLabel(p.period))) as ApexXAxis,
      yaxis: fpcChartValueAxis((value) => formatBillingMoney(value, currency, { compact: true })) as ApexYAxis,
      grid: FPC_CHART_GRID,
      legend: FPC_CHART_LEGEND_SCROLL as ApexLegend,
      tooltip: { y: { formatter: (value: number) => formatBillingMoney(value, currency) } } as ApexTooltip,
      responsive: BILLING_CHART_RESPONSIVE,
    };
  }

  /** Open receivables per dunning state: amount slices, tooltip with amount and invoice count. */
  private buildDunningLevelDonutChart(buckets: BillingDunningLevelBucket[], currency?: string) {
    const items = buckets.filter((bucket) => bucket.amount > 0 || bucket.count > 0);

    if (items.length === 0) return null;

    const label = (bucket: BillingDunningLevelBucket): string => {
      switch (bucket.key) {
        case 'overdue':
          return $localize`:@@featureAdminBilling-dunningBucketOverdue:Overdue (no notice)`;
        case 'paused':
          return $localize`:@@featureAdminBilling-dunningBucketPaused:Paused`;
        case 'in_collection':
          return $localize`:@@featureAdminBilling-dunningBucketInCollection:In collection`;
        default:
          return $localize`:@@featureAdminBilling-dunningBucketLevel:Level ${bucket.level ?? 0}:level:`;
      }
    };
    const tooltipValue = (index: number): string => {
      const bucket = items[index];
      const amount = formatBillingMoney(bucket.amount, currency);

      return bucket.count === 1
        ? $localize`:@@featureAdminBilling-dunningBucketTooltipOne:${amount}:amount: in 1 invoice`
        : $localize`:@@featureAdminBilling-dunningBucketTooltip:${amount}:amount: in ${bucket.count}:count: invoices`;
    };

    return {
      series: items.map((bucket) => bucket.amount) as ApexNonAxisChartSeries,
      chart: fpcChart('donut', 240) as ApexChart,
      labels: items.map(label),
      colors: fpcChartCategorical(items.length, this.themeService.isDarkMode()),
      dataLabels: {
        ...FPC_CHART_SLICE_LABELS,
        enabled: true,
        formatter: (percent: number) => `${percent.toFixed(1)}%`,
        style: { ...FPC_CHART_SLICE_LABELS.style, fontSize: '10px' },
      } as ApexDataLabels,
      legend: FPC_CHART_LEGEND_SCROLL as ApexLegend,
      responsive: BILLING_CHART_RESPONSIVE,
      tooltip: {
        ...FPC_CHART_SLICE_TOOLTIP,
        y: {
          formatter: (_value: number, options: { seriesIndex: number }) => tooltipValue(options.seriesIndex),
        },
      } as ApexTooltip,
    };
  }

  private buildDonutChart(items: { planName: string; totalGross: number }[], currency?: string) {
    return this.buildTurnoverDonutChart(
      items.map((i) => ({ label: i.planName, totalGross: i.totalGross })),
      currency,
    );
  }

  private buildCountryDonutChart(items: { countryName: string; totalGross: number }[], currency?: string) {
    return this.buildTurnoverDonutChart(
      items.map((i) => ({ label: i.countryName, totalGross: i.totalGross })),
      currency,
    );
  }

  private buildTurnoverDonutChart(items: { label: string; totalGross: number }[], currency?: string) {
    if (items.length === 0) return null;

    const series = items.map((i) => i.totalGross);
    const formatAmount = (value: number): string => formatBillingMoney(value, currency);

    return {
      series: series as ApexNonAxisChartSeries,
      chart: fpcChart('donut', 240) as ApexChart,
      labels: items.map((i) => i.label),
      // Distinct categorical hues (the brand palette repeats green: primary = success).
      colors: fpcChartCategorical(items.length, this.themeService.isDarkMode()),
      dataLabels: {
        ...FPC_CHART_SLICE_LABELS,
        enabled: true,
        formatter: (percent: number) => `${percent.toFixed(1)}%`,
        style: { ...FPC_CHART_SLICE_LABELS.style, fontSize: '10px' },
      } as ApexDataLabels,
      legend: FPC_CHART_LEGEND_SCROLL as ApexLegend,
      responsive: BILLING_CHART_RESPONSIVE,
      tooltip: {
        ...FPC_CHART_SLICE_TOOLTIP,
        y: {
          formatter: (value: number) => formatAmount(value),
        },
      } as ApexTooltip,
    };
  }

  private mapCustomerPreview(detail: ManualInvoiceDetailResponse): InvoicePreviewView {
    return {
      title: detail.invoiceNumber ?? detail.id,
      status: String(detail.status),
      issueDate: detail.issuedAt ?? detail.createdAt,
      dueDate: detail.dueDate,
      currency: detail.currency,
      lineItems: detail.lineItems.map((line) => ({
        description: line.description,
        quantity: line.quantity,
        unitPriceNet: line.unitPriceNet,
        lineNet: line.lineNet,
        lineTax: line.lineTax,
        taxRate: line.taxRate,
        lineGross: line.lineGross,
      })),
      taxBreakdown: (detail.taxBreakdown ?? []).map((tax) => ({
        taxRate: tax.taxRate,
        taxAmount: tax.taxAmount,
      })),
      subtotalNet: detail.subtotalNet,
      taxTotal: detail.taxTotal,
      totalGross: detail.totalGross,
      balanceDue: detail.balanceDue,
      terms: detail,
      note: detail.note ?? null,
      customerReferences: detail.customerReferences ?? null,
    };
  }

  isIssueTermsFormValid(): boolean {
    return isDocumentTermsFormValid(this.issueTermsForm);
  }

  private mapSupplierPreview(detail: SupplierInvoiceDetailResponse): InvoicePreviewView {
    return {
      title: detail.invoiceNumber ?? detail.id,
      status: String(detail.status),
      // Prefer calendar issue date over lifecycle issuedAt (archive timestamp).
      issueDate: detail.issueDate ?? detail.issuedAt ?? detail.createdAt,
      dueDate: detail.dueDate,
      currency: detail.currency,
      lineItems: detail.lineItems.map((line) => ({
        description: line.description,
        quantity: line.quantity,
        unitPriceNet: line.unitPriceNet,
        lineNet: line.lineNet,
        lineTax: line.lineTax,
        taxRate: line.taxRate,
        lineGross: line.lineGross,
        vehicleId: line.vehicleId ?? null,
      })),
      taxBreakdown: this.buildTaxBreakdownFromLines(detail.lineItems),
      subtotalNet: detail.subtotalNet,
      taxTotal: detail.taxTotal,
      totalGross: detail.totalGross,
      balanceDue: detail.balanceDue,
      customerReferences:
        detail.ourOrderReference || detail.buyerReference
          ? {
              orderReference: detail.ourOrderReference ?? null,
              orderDate: detail.ourOrderDate ?? null,
              contractReference: null,
              projectReference: null,
              buyerReference: detail.buyerReference ?? null,
            }
          : null,
      supplierReferences: true,
    };
  }

  private buildTaxBreakdownFromLines(lines: Array<{ taxRate: number; lineTax: number }>): InvoicePreviewTaxBreakdown[] {
    const byRate = new Map<number, number>();

    for (const line of lines) {
      byRate.set(line.taxRate, (byRate.get(line.taxRate) ?? 0) + line.lineTax);
    }

    return [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([taxRate, taxAmount]) => ({ taxRate, taxAmount }));
  }
}
