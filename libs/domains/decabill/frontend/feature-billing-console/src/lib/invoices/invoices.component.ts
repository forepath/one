import { CommonModule, DatePipe } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  LOCALE_ID,
  OnInit,
  signal,
  untracked,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  InvoicesFacade,
  InvoicesService,
  SubscriptionsFacade,
  type CreateInvoiceDto,
  type InvoiceDunning,
  type InvoiceDetailResponse,
  type InvoiceResponse,
  type InvoicesSummaryResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  fpcRunBulk,
  FpcTableCellDirective,
  type FpcKeyValueItem,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcSpinnerComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcSummaryCardValueDirective,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcBadgeTone,
  FpcMoneyPipe,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import {
  BehaviorSubject,
  combineLatest,
  filter,
  interval,
  map,
  firstValueFrom,
  Observable,
  of,
  switchMap,
  take,
} from 'rxjs';

import { formatBillingDate, formatBillingMoney } from '../billing-format';
import { showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import { getInvoiceStatusBadgeTone, getInvoiceStatusLabel } from '../billing-status-labels';
import { CustomerReferencesSummaryComponent } from '../customer-references/customer-references-summary/customer-references-summary.component';
import { DocumentNoteSummaryComponent } from '../document-note/document-note-summary/document-note-summary.component';
import { DocumentTermsSummaryComponent } from '../document-terms/document-terms-summary/document-terms-summary.component';
import { DunningBadgesComponent } from '../dunning/dunning-badges/dunning-badges.component';
import { dunningErrorMessage, saveDunningBlob } from '../dunning/dunning.util';
import {
  InvoiceDunningSummaryComponent,
  type DunningNoticeActionEvent,
} from '../dunning/invoice-dunning-summary/invoice-dunning-summary.component';
import { getUnnumberedInvoiceLabel } from '../named-label.util';
import { NextBillingDayPipe } from '../pipes/next-billing-day.pipe';
import {
  dbBulkSummary,
  dbCopyIdItem,
  DB_DL_PREVIEW,
  DB_DL_PAY,
  DB_DL_DOWNLOAD,
  DB_DL_DOWNLOAD_PDF,
  DB_DL_EINVOICE_XML,
  DB_DL_CREDIT_NOTE,
  DB_DL_EFFORT_REPORT,
} from '../shared/data-list';
import { FxNoticeComponent } from '../shared/fx-notice/fx-notice.component';
import { invoiceSummaryItems, invoiceTaxItems } from '../shared/invoice-totals';
import { watchMutationFeedback } from '../shared/mutation-feedback';
import { dbPagerTotal, dbServerPaging, type DbPageQuery } from '../shared/server-paging';
import { openTabFromLink } from '../shared/tab-from-link';
import { invoiceState } from '../shared/table-states';

type CustomerBillingMobilePanel = 'openOverdue' | 'history';

/** Inline while the payment provider has not confirmed yet; the outcome (confirmed / canceled) is a toast. */
type PaymentReturnFeedback = 'waiting';

@Component({
  selector: 'framework-billing-invoices',
  standalone: true,
  imports: [
    CustomerReferencesSummaryComponent,
    FpcMoneyPipe,
    CommonModule,
    FormsModule,
    NextBillingDayPipe,
    DocumentTermsSummaryComponent,
    DocumentNoteSummaryComponent,
    InvoiceDunningSummaryComponent,
    DunningBadgesComponent,
    FxNoticeComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcDataTableComponent,
    FpcKeyValueListComponent,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcSummaryCardValueDirective,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcTableCellDirective,
    FpcTabComponent,
    FpcTabGroupComponent,
  ],
  providers: [DatePipe],
  templateUrl: './invoices.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './invoices.component.scss',
})
export class InvoicesComponent implements OnInit {
  readonly createInvoiceModalOpen = signal(false);
  readonly previewInvoiceModalOpen = signal(false);

  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly invoicesFacade = inject(InvoicesFacade);
  private readonly subscriptionsFacade = inject(SubscriptionsFacade);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly datePipe = inject(DatePipe);
  private readonly invoicesService = inject(InvoicesService);

  /** Dunning of the previewed invoice (customers: read-only charges, notices and collection). */
  readonly previewDunning = signal<InvoiceDunning | null>(null);
  readonly previewDunningError = signal<string | null>(null);

  readonly pageTitle = $localize`:@@featureInvoices-title:Billing`;
  readonly mobilePanel = signal<CustomerBillingMobilePanel>('openOverdue');
  /** Open & overdue tab → `GET /invoices/open-overdue?limit&offset&search` (replace-page, `hasNext`). */
  readonly openPaging = dbServerPaging(
    (query) => {
      if (untracked(this.mobilePanel) === 'openOverdue') this.invoicesFacade.loadOpenOverdueInvoices(query);
    },
    { url: 'open-' },
  );
  /** History tab → `GET /invoices/history?limit&offset&search` (replace-page, `hasNext`). */
  readonly historyPaging = dbServerPaging(
    (query) => {
      if (untracked(this.mobilePanel) === 'history') this.invoicesFacade.loadHistoryInvoices(query);
    },
    { url: 'hist-' },
  );
  paymentReturnFeedback: PaymentReturnFeedback | null = null;

  readonly isAdmin$ = this.authFacade.canAccessBillingAdministration$;

  readonly subscriptions$ = this.subscriptionsFacade.getSubscriptions$();

  readonly selectedSubscriptionId$ = new BehaviorSubject<string>('');
  readonly previewInvoiceRefId$ = new BehaviorSubject<string | null>(null);
  readonly previewSubscriptionId$ = new BehaviorSubject<string | null>(null);

  readonly previewDetail$ = this.previewInvoiceRefId$.pipe(
    switchMap((refId) =>
      refId ? this.invoicesFacade.getInvoiceDetail$(refId) : of(null as InvoiceDetailResponse | null),
    ),
  );

  readonly openOverdueList = toSignal(this.invoicesFacade.getOpenOverdueList$(), {
    initialValue: [] as InvoiceResponse[],
  });

  readonly historyList = toSignal(this.invoicesFacade.getHistoryList$(), {
    initialValue: [] as InvoiceResponse[],
  });
  readonly openOverdueHasMore = toSignal(this.invoicesFacade.getOpenOverdueHasMore$(), { initialValue: false });
  readonly historyHasMore = toSignal(this.invoicesFacade.getHistoryHasMore$(), { initialValue: false });

  readonly invoicesCreating$ = this.invoicesFacade.getInvoicesCreating$();
  readonly invoicesError$ = this.invoicesFacade.getInvoicesError$();
  readonly invoicesMutationError$ = this.invoicesFacade.getInvoicesMutationError$();
  readonly payingInvoiceRefId$ = this.invoicesFacade.getPayingInvoiceRefId$();
  readonly invoiceDetailsLoading$ = this.invoicesFacade.getInvoiceDetailsLoading$();
  readonly invoicesSummary$ = this.invoicesFacade.getInvoicesSummary$();
  readonly invoicesSummary = toSignal(this.invoicesFacade.getInvoicesSummary$(), {
    initialValue: null as InvoicesSummaryResponse | null,
  });
  readonly invoicesSummaryLoading$ = this.invoicesFacade.getInvoicesSummaryLoading$();
  readonly openOverdueListLoading$ = this.invoicesFacade.getOpenOverdueListLoading$();
  readonly openOverdueListError$ = this.invoicesFacade.getOpenOverdueListError$();
  readonly historyListLoading$ = this.invoicesFacade.getHistoryListLoading$();
  readonly historyListError$ = this.invoicesFacade.getHistoryListError$();
  readonly openOverdueListError = toSignal(this.openOverdueListError$, { initialValue: null });
  readonly historyListError = toSignal(this.historyListError$, { initialValue: null });
  private readonly locale = inject(LOCALE_ID);

  readonly openOverdueListLabel = $localize`:@@featureInvoices-openOverdueList:Open and overdue invoices`;
  readonly historyListLabel = $localize`:@@featureInvoices-historyList:Invoice history`;
  readonly searchOpenOverdueLabel = $localize`:@@featureInvoices-searchOpenOverdue:Search invoices`;
  readonly searchHistoryLabel = $localize`:@@featureInvoices-searchHistory:Search invoice history`;
  readonly downloadPdfsLabel = $localize`:@@featureInvoices-downloadSelected:Download PDFs`;
  readonly downloadLabel = DB_DL_DOWNLOAD;
  readonly einvoiceXmlLabel = DB_DL_EINVOICE_XML;

  /** Open / overdue: State · Invoice · subscription · balance · issued · due. */
  readonly openColumns = this.invoiceColumns(false);
  /** History: State · Invoice · subscription · total (gross) · issued · due. */
  readonly openOverdueTotal = computed(() =>
    dbPagerTotal(this.openPaging.search(), this.invoicesSummary()?.openOverdueCount),
  );
  readonly historyTotal = computed(() =>
    dbPagerTotal(this.historyPaging.search(), this.invoicesSummary()?.historyCount),
  );
  readonly historyColumns = this.invoiceColumns(true);

  readonly selectedOpen = signal<readonly string[]>([]);
  readonly selectedHistory = signal<readonly string[]>([]);

  readonly invoiceMenu = (inv: InvoiceResponse): FpcMenuItem[] => {
    const menu: FpcMenuItem[] = [];

    if (inv.canPreview) menu.push({ id: 'preview', label: DB_DL_PREVIEW, icon: 'eye' });

    if (this.shouldShowPayButton(inv)) {
      menu.push({
        id: 'pay',
        label: DB_DL_PAY,
        icon: 'credit-card',
        disabled: !inv.canPay || this.isBelowMinimumPaymentAmount(inv),
        title: this.payButtonTitle(inv),
      });
    }

    if (inv.canDownload) {
      menu.push({ id: 'download', label: DB_DL_DOWNLOAD_PDF, icon: 'file-earmark-pdf' });
      menu.push({ id: 'download-einvoice', label: DB_DL_EINVOICE_XML, icon: 'filetype-xml' });
    }

    if (inv.canDownloadVoidDocument) {
      menu.push({ id: 'download-void', label: DB_DL_CREDIT_NOTE, icon: 'file-earmark-x' });
    }

    if (inv.canDownloadEffortReport) {
      menu.push({ id: 'download-time', label: DB_DL_EFFORT_REPORT, icon: 'file-earmark-text' });
    }

    menu.push(dbCopyIdItem());

    return menu;
  };

  readonly selectedSubscription$ = combineLatest([this.subscriptions$, this.selectedSubscriptionId$]).pipe(
    map(([subscriptions, id]) => subscriptions.find((s) => s.id === id) ?? null),
  );

  readonly isCreateInvoiceDisabled$ = combineLatest([this.invoicesCreating$, this.selectedSubscription$]).pipe(
    map(([creating, sub]) => creating === true || (sub?.status === 'canceled' && sub?.nextBillingAt !== null)),
  );

  createInvoiceDescription = '';

  readonly createInvoiceDisabledTitle = $localize`:@@featureInvoices-createInvoiceDisabledFinalized:Subscription is finalized; no further invoices can be created.`;
  readonly payInvoiceTitle = $localize`:@@featureInvoices-payButtonTitle:Pay invoice`;
  readonly openOverdueCountLabel = $localize`:@@featureInvoices-openOverdueCount:Open and overdue invoices`;
  readonly openOverdueTotalLabel = $localize`:@@featureInvoices-openOverdueTotal:Open total amount`;
  readonly nextBillingDayLabel = $localize`:@@featureInvoices-nextBillingDay:Your next billing day`;
  readonly unbilledTotalLabel = $localize`:@@featureInvoices-unbilledTotal:Unbilled amount`;
  private readonly defaultMinCheckoutPaymentAmount = 1;

  constructor() {
    openTabFromLink({ open: 'openOverdue', history: 'history' } as const, (tab) => this.mobilePanel.set(tab));

    // A tab switch loads the shown tab's current page (the hidden tab does not query).
    let firstPanel = true;

    effect(() => {
      const panel = this.mobilePanel();

      if (firstPanel) {
        firstPanel = false;

        return;
      }

      untracked(() => (panel === 'history' ? this.historyPaging : this.openPaging).reload());
    });
  }

  ngOnInit(): void {
    this.subscriptionsFacade.loadSubscriptions();
    this.invoicesFacade.loadInvoicesSummary();
    this.handlePaymentReturnQueryParams();

    watchBillingMutationModalClose({
      loading$: this.invoicesCreating$,
      error$: this.invoicesMutationError$,
      open: this.createInvoiceModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.createInvoiceDescription = '';
        this.notify.success($localize`:@@featureInvoices-createdToast:Invoice created.`);
      },
    });

    // Neither the create dialog nor the pay button shows the error inline: failures are toasts.
    for (const loading$ of [this.invoicesCreating$, this.payingInvoiceRefId$.pipe(map((id) => id !== null))]) {
      watchMutationFeedback({
        loading$,
        error$: this.invoicesMutationError$,
        notify: this.notify,
        destroyRef: this.destroyRef,
      });
    }
  }

  private handlePaymentReturnQueryParams(): void {
    const queryParamMap = this.route.snapshot.queryParamMap;
    const paymentParam = queryParamMap.get('payment');
    const invoiceRefId = queryParamMap.get('invoiceRefId')?.trim() || null;
    const subscriptionId = queryParamMap.get('subscriptionId')?.trim() || undefined;

    if (paymentParam === 'success') {
      this.paymentReturnFeedback = 'waiting';
      this.startPaymentConfirmationPoll(subscriptionId, invoiceRefId);
    } else if (paymentParam === 'cancel') {
      this.notify.warning(
        $localize`:@@featureInvoices-paymentCanceled:Payment was canceled. You can try again from an open invoice.`,
      );
    }

    if (paymentParam) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { payment: null, subscriptionId: null, invoiceRefId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  private startPaymentConfirmationPoll(subscriptionId: string | undefined, invoiceRefId: string | null): void {
    this.refreshPaymentReturnData(subscriptionId, invoiceRefId);

    interval(3000)
      .pipe(
        take(20),
        filter(() => this.paymentReturnFeedback === 'waiting'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.refreshPaymentReturnData(subscriptionId, invoiceRefId);
      });

    if (!invoiceRefId) {
      return;
    }

    this.invoicesFacade
      .getInvoiceDetail$(invoiceRefId)
      .pipe(
        filter((detail) => this.isInvoicePaymentConfirmed(detail)),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (this.paymentReturnFeedback === 'waiting') {
          this.paymentReturnFeedback = null;
          this.notify.success(
            $localize`:@@featureInvoices-paymentConfirmed:Payment confirmed. Your invoice is marked as paid.`,
          );
          this.cdr.detectChanges();
        }
      });
  }

  private refreshPaymentReturnData(subscriptionId: string | undefined, invoiceRefId: string | null): void {
    const silent = { silent: true } as const;

    this.invoicesFacade.loadInvoicesSummary(silent);

    // The shown tab's current page, silently (no spinner, rows replaced when the answer arrives).
    if (this.mobilePanel() === 'history') {
      this.invoicesFacade.loadHistoryInvoices({ ...silent, ...this.currentQuery(this.historyPaging) });
    } else {
      this.invoicesFacade.loadOpenOverdueInvoices({ ...silent, ...this.currentQuery(this.openPaging) });
    }

    if (invoiceRefId) {
      this.invoicesFacade.loadInvoiceDetails(subscriptionId, invoiceRefId, silent);
    }
  }

  private isInvoicePaymentConfirmed(detail: InvoiceDetailResponse | null): boolean {
    if (!detail) {
      return false;
    }

    return detail.status === 'paid' || Number(detail.balanceDue) <= 0;
  }

  onSelectSubscription(subscriptionId: string): void {
    const id = subscriptionId || '';

    this.selectedSubscriptionId$.next(id);

    if (id) {
      this.invoicesFacade.loadInvoices(id);
    }
  }

  private currentQuery(paging: { search: () => string; page: () => number; pageSize: () => number }): DbPageQuery {
    return { search: paging.search().trim() || undefined, page: paging.page(), pageSize: paging.pageSize() };
  }

  openCreateInvoiceModal(): void {
    this.createInvoiceDescription = '';
    showBillingModal(this.createInvoiceModalOpen);
  }

  onSubmitCreateInvoice(): void {
    const id = this.selectedSubscriptionId$.value;

    if (!id) return;

    const dto: CreateInvoiceDto | undefined = this.createInvoiceDescription?.trim()
      ? { description: this.createInvoiceDescription.trim() }
      : undefined;

    this.invoicesFacade.createInvoice(id, dto);
  }

  get selectedSubscriptionId(): string {
    return this.selectedSubscriptionId$.value;
  }
  set selectedSubscriptionId(value: string) {
    this.onSelectSubscription(value ?? '');
  }

  openPreview(subscriptionId: string | undefined, inv: InvoiceResponse): void {
    const resolvedSubscriptionId = subscriptionId ?? inv.subscriptionId ?? undefined;

    this.previewSubscriptionId$.next(resolvedSubscriptionId ?? null);
    this.previewInvoiceRefId$.next(inv.id);
    this.invoicesFacade.loadInvoiceDetails(resolvedSubscriptionId, inv.id);
    this.loadPreviewDunning(inv);
    showBillingModal(this.previewInvoiceModalOpen);
  }

  private loadPreviewDunning(inv: InvoiceResponse): void {
    this.previewDunning.set(null);
    this.previewDunningError.set(null);

    if (!inv.dunningStatus) return;

    this.invoicesService
      .getInvoiceDunning(inv.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (dunning) => {
          // Ignore late answers of a previously opened preview.
          if (this.previewInvoiceRefId$.value === inv.id) this.previewDunning.set(dunning);
        },
        error: (error) => this.previewDunningError.set(dunningErrorMessage(error)),
      });
  }

  /** Customers can only download their notices. */
  onPreviewNoticeAction(event: DunningNoticeActionEvent): void {
    const dunning = this.previewDunning();

    if (event.action !== 'download' || !dunning) return;

    this.invoicesService
      .downloadDunningNoticePdf(dunning.invoiceId, event.notice.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => saveDunningBlob(blob, `${event.notice.number}.pdf`),
        error: (error) => this.previewDunningError.set(dunningErrorMessage(error)),
      });
  }

  payInvoice(subscriptionId: string | undefined, inv: InvoiceResponse): void {
    if (!inv.canPay || this.isBelowMinimumPaymentAmount(inv)) return;

    const resolvedSubscriptionId = subscriptionId ?? inv.subscriptionId ?? undefined;

    this.invoicesFacade.initiatePayment(resolvedSubscriptionId, inv.id);
  }

  shouldShowPayButton(inv: InvoiceResponse): boolean {
    return inv.canPay || this.isBelowMinimumPaymentAmount(inv);
  }

  isPayButtonDisabled(inv: InvoiceResponse, payingInvoiceRefId: string | null): boolean {
    return !inv.canPay || payingInvoiceRefId === inv.id || this.isBelowMinimumPaymentAmount(inv);
  }

  isBelowMinimumPaymentAmount(inv: InvoiceResponse): boolean {
    // The server compares in the minimum's currency (EUR) at today's rate; the local check is only a fallback.
    if (typeof inv.belowMinimumPayment === 'boolean') {
      return inv.belowMinimumPayment;
    }

    const balance = Number(inv.balance ?? 0);

    return balance > 0 && balance < this.resolveMinCheckoutPaymentAmount();
  }

  payButtonTitle(inv: InvoiceResponse): string {
    if (this.isBelowMinimumPaymentAmount(inv)) {
      const min = formatBillingMoney(
        this.resolveMinCheckoutPaymentAmount(),
        this.invoicesSummary()?.minCheckoutPaymentCurrency ?? 'EUR',
      );

      return $localize`:@@featureInvoices-payBelowMinimumTitle:Payment is only available for amounts of ${min}:min: or more.`;
    }

    return this.payInvoiceTitle;
  }

  private resolveMinCheckoutPaymentAmount(): number {
    const fromSummary = this.invoicesSummary()?.minCheckoutPaymentAmount;

    if (typeof fromSummary === 'number' && Number.isFinite(fromSummary) && fromSummary > 0) {
      return fromSummary;
    }

    return this.defaultMinCheckoutPaymentAmount;
  }

  /** Footer Download of the preview modal: the subscription the preview was opened for, else the invoice's own. */
  downloadPreviewInvoice(detail: InvoiceDetailResponse): void {
    this.downloadInvoice(this.previewSubscriptionId$.value ?? undefined, detail);
  }

  downloadInvoice(
    subscriptionId: string | undefined,
    inv: Pick<InvoiceResponse, 'id' | 'subscriptionId' | 'invoiceNumber' | 'canDownload'>,
  ): void {
    if (!inv.canDownload) return;

    const resolvedSubscriptionId = subscriptionId ?? inv.subscriptionId ?? undefined;

    this.downloadPdfBlob(
      this.invoicesFacade.downloadInvoicePdf(resolvedSubscriptionId, inv.id),
      `${inv.invoiceNumber ?? inv.id}.pdf`,
    );
  }

  /** Structured e-invoice XML (the invoice's e-invoice format: XRechnung, Peppol, Factur-X CII …). */
  downloadEinvoice(inv: Pick<InvoiceResponse, 'id' | 'invoiceNumber' | 'canDownload'>): void {
    if (!inv.canDownload) return;

    this.downloadPdfBlob(this.invoicesFacade.downloadEinvoiceXml(inv.id), `${inv.invoiceNumber ?? inv.id}.xml`);
  }

  downloadVoidDocument(subscriptionId: string | undefined, inv: InvoiceResponse): void {
    if (!inv.canDownloadVoidDocument) return;

    const resolvedSubscriptionId = subscriptionId ?? inv.subscriptionId ?? undefined;

    this.downloadPdfBlob(
      this.invoicesFacade.downloadVoidDocumentPdf(resolvedSubscriptionId, inv.id),
      `${inv.voidDocumentNumber ?? `${inv.invoiceNumber ?? inv.id}-void`}.pdf`,
    );
  }

  downloadEffortReport(subscriptionId: string | undefined, inv: InvoiceResponse): void {
    if (!inv.canDownloadEffortReport) return;

    const resolvedSubscriptionId = subscriptionId ?? inv.subscriptionId ?? undefined;

    this.downloadPdfBlob(
      this.invoicesFacade.downloadEffortReportPdf(resolvedSubscriptionId, inv.id),
      `effort-report-${inv.invoiceNumber ?? inv.id}.pdf`,
    );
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
    });
  }

  onInvoiceActivate(inv: InvoiceResponse): void {
    if (inv.canPreview) this.openPreview(undefined, inv);
  }

  onInvoiceAction(inv: InvoiceResponse, action: string): void {
    if (action === 'preview') this.openPreview(undefined, inv);
    else if (action === 'pay') this.payInvoice(undefined, inv);
    else if (action === 'download') this.downloadInvoice(undefined, inv);
    else if (action === 'download-einvoice') this.downloadEinvoice(inv);
    else if (action === 'download-void') this.downloadVoidDocument(undefined, inv);
    else if (action === 'download-time') this.downloadEffortReport(undefined, inv);
    else if (action === 'copy-id') fpcCopyText(inv.id);
  }

  /** Selected invoices (of the active tab) that have a PDF. */
  downloadable(ids: readonly string[]): InvoiceResponse[] {
    const selected = new Set(ids);
    const rows = this.mobilePanel() === 'history' ? this.historyList() : this.openOverdueList();

    return rows.filter((inv) => selected.has(inv.id) && inv.canDownload);
  }

  /** Bulk "Download PDFs": one PDF request per invoice (same endpoint as the row action), per-invoice result. */
  async downloadSelected(ids: readonly string[]): Promise<void> {
    const invoices = this.downloadable(ids);

    if (invoices.length === 0) return;

    const result = await fpcRunBulk(invoices, async (inv) => {
      const blob = await firstValueFrom(
        this.invoicesFacade.downloadInvoicePdf(inv.subscriptionId ?? undefined, inv.id),
      );

      this.saveBlob(blob, `${inv.invoiceNumber ?? inv.id}.pdf`);
    });

    this.notify.result(dbBulkSummary(result, (inv) => this.invoiceDisplayTitle(inv)));
    this.selectedOpen.set([]);
    this.selectedHistory.set([]);
  }

  taxItems(detail: InvoiceDetailResponse): FpcKeyValueItem[] {
    return invoiceTaxItems(detail, this.locale);
  }

  summaryItems(detail: InvoiceDetailResponse): FpcKeyValueItem[] {
    return invoiceSummaryItems(detail, this.locale);
  }

  private invoiceColumns(showTotalGross: boolean): FpcTableColumn<InvoiceResponse>[] {
    return [
      {
        id: 'status',
        label: $localize`:@@featureInvoices-colStatus:Status`,
        type: 'state',
        state: (inv) => invoiceState(inv.status),
      },
      {
        id: 'invoice',
        label: $localize`:@@featureInvoices-colInvoice:Invoice`,
        value: (inv) => this.invoiceDisplayTitle(inv),
        required: true,
        priority: 1,
      },
      {
        id: 'subscription',
        label: $localize`:@@featureInvoices-colSubscription:Subscription`,
        value: (inv) => inv.subscriptionNumber ?? '',
        priority: 2,
      },
      {
        id: 'amount',
        label: showTotalGross
          ? $localize`:@@featureInvoices-colTotal:Total`
          : $localize`:@@featureInvoices-colBalance:Balance`,
        value: (inv) => {
          const amount = this.invoiceListAmount(inv, showTotalGross);

          return amount === null ? '' : formatBillingMoney(amount);
        },
        align: 'end',
        priority: 1,
      },
      {
        id: 'issued',
        label: $localize`:@@featureInvoices-colIssued:Issued`,
        value: (inv) => inv.issuedAt ?? inv.createdAt ?? '',
        priority: 2,
      },
      {
        id: 'due',
        label: $localize`:@@featureInvoices-colDue:Due`,
        value: (inv) => inv.dueDate ?? '',
        priority: 2,
      },
      {
        id: 'dunning',
        label: $localize`:@@featureInvoices-colDunning:Reminders`,
        // Sorts by level; the cell shows level and status badges.
        value: (inv) => (inv.dunningStatus ? (inv.dunningLevel ?? 0) : ''),
        priority: 2,
      },
    ];
  }

  private saveBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  getInvoiceStatus(status: string | null | undefined): string {
    return getInvoiceStatusLabel(status);
  }

  invoiceStatusBadgeTone(status: string | null | undefined): FpcBadgeTone {
    return getInvoiceStatusBadgeTone(status);
  }

  invoiceDisplayTitle(invoice: InvoiceResponse): string {
    return invoice.invoiceNumber?.trim() || getUnnumberedInvoiceLabel();
  }

  invoiceListAmount(invoice: InvoiceResponse, showTotalGross = false): number | null {
    const amount = showTotalGross ? invoice.totalGross : invoice.balance;

    if (amount === null || amount === undefined) {
      return null;
    }

    return Number(amount);
  }

  /** Issue date; drafts / legacy rows without one fall back to the record date. */
  invoiceIssuedAt(inv: InvoiceResponse): string {
    return this.formatDate(inv.issuedAt ?? inv.createdAt);
  }

  /** Overdue due dates are emphasised (DB-25): status `overdue`, or an open balance past its due date. */
  isInvoiceOverdue(inv: InvoiceResponse, now: Date = new Date()): boolean {
    if (inv.status === 'overdue') {
      return true;
    }

    if (inv.status !== 'issued' && inv.status !== 'partially_paid') {
      return false;
    }

    const due = inv.dueDate ? new Date(inv.dueDate) : null;

    return !!due && !Number.isNaN(due.getTime()) && due.getTime() < now.getTime();
  }

  invoiceDueDate(inv: InvoiceResponse): string {
    return this.formatDate(inv.dueDate);
  }

  formatDate(value?: string | null): string {
    if (!value) return '-';

    return formatBillingDate(value, '-');
  }

  onMobilePanelTabChange(tabId: string | null): void {
    if (tabId === 'openOverdue' || tabId === 'history') {
      this.mobilePanel.set(tabId);
    }
  }

  mobilePanelLabel(panel: CustomerBillingMobilePanel): string {
    return panel === 'openOverdue'
      ? $localize`:@@featureInvoices-mobileOpenOverdue:Open and overdue`
      : $localize`:@@featureInvoices-mobileHistory:History`;
  }
}
