import { CommonModule, DatePipe } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
  ChangeDetectionStrategy,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  CustomerReferencesService,
  type CustomerReferenceScope,
  OffersFacade,
  type CustomerOfferDetailResponse,
  type CustomerOfferListItem,
  type OffersSummaryResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcMoneyPipe,
  FpcPageHeaderComponent,
  fpcRunBulk,
  FpcSpinnerComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcSummaryCardValueDirective,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcBadgeTone,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { BehaviorSubject, firstValueFrom, map, of, switchMap } from 'rxjs';

import { formatBillingDate, formatBillingMoney } from '../billing-format';
import {
  type BillingModalSwapState,
  restoreUnderlyingBillingModal,
  showBillingModal,
  swapToOverlayBillingModal,
  watchBillingMutationModalClose,
} from '../billing-modal';
import { canCustomerRespondToOffer, getOfferStatusBadgeTone, getOfferStatusLabel } from '../billing-status-labels';
import { CustomerReferencesOrderFormComponent } from '../customer-references/customer-references-order-form/customer-references-order-form.component';
import { CustomerReferencesSummaryComponent } from '../customer-references/customer-references-summary/customer-references-summary.component';
import {
  customerReferencesFormToInput,
  customerReferencesToForm,
  emptyCustomerReferencesForm,
  hasCustomerReferences,
  isCustomerReferencesFormValid,
  referencesErrorMessage,
  uploadOrderReferenceDocument,
} from '../customer-references/customer-references.util';
import { DocumentNoteSummaryComponent } from '../document-note/document-note-summary/document-note-summary.component';
import { DocumentTermsSummaryComponent } from '../document-terms/document-terms-summary/document-terms-summary.component';
import { getUnnumberedOfferLabel } from '../named-label.util';
import { formatOfferInvoicing } from '../offer-invoicing/offer-invoicing.util';
import {
  buildCloudAccountSelections,
  cloudAccountSelectionsComplete,
} from '../plan-order-configurator/customer-cloud-order.util';
import { OfferCloudAccountChoicesComponent } from '../plan-order-configurator/offer-cloud-account-choices/offer-cloud-account-choices.component';
import { dbBulkSummary, DB_DL_PREVIEW, DB_DL_DOWNLOAD_PDF } from '../shared/data-list';
import { watchMutationFeedback } from '../shared/mutation-feedback';
import { OfferLineStartPricesComponent } from '../shared/offer-line-start-prices/offer-line-start-prices.component';
import { dbServerPaging } from '../shared/server-paging';
import { openTabFromLink } from '../shared/tab-from-link';
import { offerState } from '../shared/table-states';

type CustomerOffersTab = 'pending' | 'history';

@Component({
  selector: 'framework-billing-offers-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    OfferCloudAccountChoicesComponent,
    OfferLineStartPricesComponent,
    DocumentTermsSummaryComponent,
    DocumentNoteSummaryComponent,
    CustomerReferencesOrderFormComponent,
    CustomerReferencesSummaryComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcDataTableComponent,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcSummaryCardValueDirective,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcConfirmDialogComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcMoneyPipe,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
  ],
  providers: [DatePipe],
  templateUrl: './offers-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './offers-page.component.scss',
})
export class OffersPageComponent implements OnInit {
  readonly previewOfferModalOpen = signal(false);
  readonly declineConfirmModalOpen = signal(false);
  /** Accept dialog: the customer's references (purchase order) and an optional purchase order document. */
  readonly acceptModalOpen = signal(false);
  private readonly acceptModalSwap: BillingModalSwapState = { suspended: false };
  readonly acceptTarget = signal<CustomerOfferDetailResponse | null>(null);
  readonly acceptReferences = signal(emptyCustomerReferencesForm());
  readonly acceptDocument = signal<File | null>(null);
  readonly acceptUploading = signal(false);
  readonly acceptError = signal<string | null>(null);
  /** Chosen cloud account per customer cloud plan line. */
  readonly acceptCloudSelections = signal<Record<string, string>>({});
  readonly acceptValid = computed(
    () =>
      isCustomerReferencesFormValid(this.acceptReferences(), this.acceptTarget()?.customerReferenceRequired ?? false) &&
      cloudAccountSelectionsComplete(this.acceptTarget()?.lineItems ?? [], this.acceptCloudSelections()),
  );
  readonly ownReferences: CustomerReferenceScope = { kind: 'customer' };
  private readonly customerReferences = inject(CustomerReferencesService);

  private readonly destroyRef = inject(DestroyRef);
  private readonly offersFacade = inject(OffersFacade);
  private readonly datePipe = inject(DatePipe);
  private readonly notify = inject(NotifyService);
  /** Which response is running (picks the success toast). */
  private lastResponse: 'accept' | 'decline' | null = null;

  readonly activeTab = signal<CustomerOffersTab>('pending');
  readonly searchPendingPlaceholder = $localize`:@@featureOffers-searchPending:Search pending offers`;
  readonly searchHistoryPlaceholder = $localize`:@@featureOffers-searchHistory:Search offer history`;
  readonly downloadPdfsLabel = $localize`:@@featureOffers-bulkDownload:Download PDFs`;
  readonly columns: FpcTableColumn<CustomerOfferListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@featureOffers-colStatus:Status`,
      type: 'state',
      state: (offer) => offerState(offer.status),
    },
    {
      id: 'name',
      label: $localize`:@@featureOffers-colOffer:Offer`,
      value: (offer) => this.offerDisplayTitle(offer),
      required: true,
      priority: 1,
    },
    {
      id: 'total',
      label: $localize`:@@featureOffers-colTotal:Total (gross)`,
      value: (offer) => offer.totalGross,
      align: 'end',
      priority: 1,
    },
    {
      id: 'expires',
      label: $localize`:@@featureOffers-colExpires:Expires`,
      value: (offer) => offer.expiresAt ?? '',
      priority: 2,
    },
  ];
  readonly rowMenu = (offer?: CustomerOfferListItem): FpcMenuItem[] => [
    { id: 'preview', label: DB_DL_PREVIEW, icon: 'eye' },
    { id: 'download', label: DB_DL_DOWNLOAD_PDF, icon: 'file-earmark-pdf' },
    ...(offer?.canDownloadConfirmation
      ? [{ id: 'download-confirmation', label: this.downloadConfirmationLabel, icon: 'file-earmark-check' }]
      : []),
  ];
  readonly downloadConfirmationLabel = $localize`:@@featureOffers-downloadConfirmation:Download order confirmation`;
  readonly selected = signal<readonly string[]>([]);
  readonly selectedOffers = computed(() => {
    const ids = new Set(this.selected());
    const rows = this.activeTab() === 'pending' ? this.pendingList() : this.historyList();

    return rows.filter((offer) => ids.has(offer.id));
  });
  /** Pending tab → `GET /offers/pending?limit&offset&search` (replace-page; only while the tab is shown). */
  readonly pendingPaging = dbServerPaging(
    (query) => {
      if (untracked(this.activeTab) === 'pending') this.offersFacade.loadPendingOffers(query);
    },
    { url: 'pend-' },
  );
  /** History tab → `GET /offers/history?limit&offset&search` (replace-page; only while the tab is shown). */
  readonly historyPaging = dbServerPaging(
    (query) => {
      if (untracked(this.activeTab) === 'history') this.offersFacade.loadHistoryOffers(query);
    },
    { url: 'hist-' },
  );

  readonly previewOfferId$ = new BehaviorSubject<string | null>(null);
  readonly previewDetail$ = this.previewOfferId$.pipe(
    switchMap((offerId) => (offerId ? this.offersFacade.getOfferDetail$(offerId) : of(null))),
  );

  readonly pendingList = toSignal(this.offersFacade.getPendingList$(), {
    initialValue: [] as CustomerOfferListItem[],
  });
  readonly historyList = toSignal(this.offersFacade.getHistoryList$(), {
    initialValue: [] as CustomerOfferListItem[],
  });
  readonly pendingTotal = toSignal(this.offersFacade.getPendingTotal$(), { initialValue: 0 });
  readonly historyTotal = toSignal(this.offersFacade.getHistoryTotal$(), { initialValue: 0 });
  readonly offersSummary = toSignal(this.offersFacade.getOffersSummary$(), {
    initialValue: null as OffersSummaryResponse | null,
  });

  readonly offersSummary$ = this.offersFacade.getOffersSummary$();
  readonly offersSummaryLoading$ = this.offersFacade.getOffersSummaryLoading$();
  readonly pendingListLoading$ = this.offersFacade.getPendingListLoading$();
  readonly pendingListError$ = this.offersFacade.getPendingListError$();
  readonly historyListLoading$ = this.offersFacade.getHistoryListLoading$();
  readonly historyListError$ = this.offersFacade.getHistoryListError$();
  readonly offerDetailsLoading$ = this.offersFacade.getOfferDetailsLoading$();
  readonly respondingOfferId$ = this.offersFacade.getRespondingOfferId$();
  readonly offersError$ = this.offersFacade.getOffersError$();
  readonly offersMutationError$ = this.offersFacade.getOffersMutationError$();
  readonly pageTitle = $localize`:@@featureOffers-title:Offers`;
  readonly pendingCountLabel = $localize`:@@featureOffers-pendingCount:Pending offers`;
  readonly actionRequiredCountLabel = $localize`:@@featureOffers-actionRequiredCount:Action required`;
  readonly acceptedCountLabel = $localize`:@@featureOffers-acceptedCount:Accepted`;
  readonly historyCountLabel = $localize`:@@featureOffers-historyCount:History`;

  pendingDeclineOfferId: string | null = null;

  ngOnInit(): void {
    this.offersFacade.loadOffersSummary();

    const responding$ = this.respondingOfferId$.pipe(map((id) => id !== null));

    // The preview shows no inline error: a failed accept / decline becomes an error toast (the preview stays open).
    watchMutationFeedback({
      loading$: responding$,
      error$: this.offersMutationError$,
      notify: this.notify,
      destroyRef: this.destroyRef,
      success: () =>
        this.lastResponse === 'decline'
          ? $localize`:@@featureOffers-declinedToast:Offer declined.`
          : this.lastResponse === 'accept'
            ? $localize`:@@featureOffers-acceptedToast:Offer accepted.`
            : null,
    });
    watchBillingMutationModalClose({
      loading$: responding$,
      error$: this.offersMutationError$,
      open: this.previewOfferModalOpen,
      destroyRef: this.destroyRef,
    });
  }

  constructor() {
    openTabFromLink({ open: 'pending', history: 'history' } as const, (tab) => this.onTabChange(tab));

    // A tab switch loads the shown tab's current page (the hidden tab does not query).
    let firstTab = true;

    effect(() => {
      const tab = this.activeTab();

      if (firstTab) {
        firstTab = false;

        return;
      }

      untracked(() => (tab === 'history' ? this.historyPaging : this.pendingPaging).reload());
    });
  }

  onRowAction(offer: CustomerOfferListItem, action: string): void {
    if (action === 'preview') this.openPreview(offer);
    else if (action === 'download') this.downloadOfferPdf(offer);
    else if (action === 'download-confirmation') this.downloadConfirmationPdf(offer);
  }

  /** Bulk Download PDFs: one `GET /offers/:id/pdf` per selected offer, saved one by one. */
  async downloadSelected(): Promise<void> {
    const offers = this.selectedOffers();

    if (offers.length === 0) return;

    const result = await fpcRunBulk(
      offers,
      async (offer) => {
        const blob = await firstValueFrom(this.offersFacade.downloadOfferPdf(offer.id));

        this.saveBlob(blob, `${offer.offerNumber ?? offer.id}.pdf`);
      },
      1,
    );

    this.notify.result(dbBulkSummary(result, (offer) => this.offerDisplayTitle(offer)));
    this.selected.set([]);
  }

  offerTotal(offer: CustomerOfferListItem): string {
    return formatBillingMoney(offer.totalGross, offer.currency);
  }

  offerExpiresAt(offer: CustomerOfferListItem): string | null | undefined {
    return offer.expiresAt;
  }

  openPreview(offer: CustomerOfferListItem): void {
    this.previewOfferId$.next(offer.id);
    this.offersFacade.loadOfferDetails(offer.id);
    showBillingModal(this.previewOfferModalOpen);
  }

  /** Opens the accept dialog prefilled with the references already on the offer. */
  acceptOffer(detail: CustomerOfferDetailResponse): void {
    this.acceptTarget.set(detail);
    this.acceptCloudSelections.set({});
    this.acceptReferences.set(customerReferencesToForm(detail.customerReferences));
    this.acceptDocument.set(null);
    this.acceptError.set(null);
    // The preview steps aside while the accept dialog is open and comes back (with the result) when it closes.
    swapToOverlayBillingModal({
      underlyingOpen: this.previewOfferModalOpen,
      overlayOpen: this.acceptModalOpen,
      swapState: this.acceptModalSwap,
    });
  }

  onAcceptModalClosed(): void {
    restoreUnderlyingBillingModal({ underlyingOpen: this.previewOfferModalOpen, swapState: this.acceptModalSwap });
  }

  /** Stores the purchase order document (if any) first, then accepts with the given references. */
  confirmAccept(): void {
    const target = this.acceptTarget();

    if (!target || !this.acceptValid() || this.acceptUploading()) return;

    const input = customerReferencesFormToInput(this.acceptReferences());
    const references = hasCustomerReferences(input) ? input : undefined;
    const document = this.acceptDocument();
    const cloudAccountSelections = buildCloudAccountSelections(target.lineItems ?? [], this.acceptCloudSelections());
    const accept = () => {
      this.acceptModalOpen.set(false);
      this.lastResponse = 'accept';

      if (cloudAccountSelections) {
        this.offersFacade.acceptOffer(target.id, references, cloudAccountSelections);
      } else {
        this.offersFacade.acceptOffer(target.id, references);
      }
    };

    if (!document || !input.orderReference) {
      accept();

      return;
    }

    this.acceptUploading.set(true);
    this.acceptError.set(null);
    uploadOrderReferenceDocument(this.customerReferences, this.ownReferences, input, document).subscribe({
      next: () => {
        this.acceptUploading.set(false);
        accept();
      },
      error: (error: unknown) => {
        this.acceptUploading.set(false);
        this.acceptError.set(referencesErrorMessage(error));
      },
    });
  }

  openDeclineConfirm(offerId: string): void {
    this.pendingDeclineOfferId = offerId;
    showBillingModal(this.declineConfirmModalOpen);
  }

  confirmDecline(): void {
    if (!this.pendingDeclineOfferId) return;

    this.lastResponse = 'decline';
    this.offersFacade.declineOffer(this.pendingDeclineOfferId);
    this.pendingDeclineOfferId = null;
  }

  downloadOfferPdf(offer: CustomerOfferListItem): void {
    this.downloadPdfBlob(this.offersFacade.downloadOfferPdf(offer.id), `${offer.offerNumber ?? offer.id}.pdf`);
  }

  /** Order confirmation of an accepted offer (`{offerNumber}-OC`). */
  downloadConfirmationPdf(offer: CustomerOfferListItem): void {
    if (!offer.canDownloadConfirmation) return;

    this.downloadPdfBlob(
      this.offersFacade.downloadConfirmationPdf(offer.id),
      `${offer.confirmationNumber ?? `${offer.offerNumber ?? offer.id}-OC`}.pdf`,
    );
  }

  /** Invoicing applies to one-off (standard / article) positions not billed to open positions. */
  hasOneOffLines(detail: CustomerOfferDetailResponse): boolean {
    const lineTypes = detail.lineItems.map((line) => line.lineType);
    const oneOff = lineTypes.some((type) => type === 'standard' || type === 'article');

    return oneOff && !(detail.billToOpenPositions && lineTypes.includes('plan_template'));
  }

  /** When the one-off positions of the offer are invoiced after acceptance. */
  invoicingLabel(detail: CustomerOfferDetailResponse): string {
    return formatOfferInvoicing(detail.invoicing);
  }

  private downloadPdfBlob(source: ReturnType<OffersFacade['downloadOfferPdf']>, filename: string): void {
    source.subscribe({
      next: (blob) => this.saveBlob(blob, filename),
      error: (error: unknown) =>
        this.notify.error(error, {
          fallback: $localize`:@@featureOffers-downloadFailedToast:The PDF could not be downloaded.`,
        }),
    });
  }

  private saveBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  offerStatusLabel(status: string | null | undefined): string {
    return getOfferStatusLabel(status);
  }

  offerStatusBadgeTone(status: string | null | undefined): FpcBadgeTone {
    return getOfferStatusBadgeTone(status);
  }

  canRespond(status: string | null | undefined): boolean {
    return canCustomerRespondToOffer(status);
  }

  offerDisplayTitle(offer: CustomerOfferListItem): string {
    return offer.offerNumber?.trim() || getUnnumberedOfferLabel();
  }

  formatDate(value?: string | null): string {
    if (!value) return '-';

    return formatBillingDate(value, '-');
  }

  onTabChange(tabId: string | null): void {
    if (tabId === 'pending' || tabId === 'history') {
      this.activeTab.set(tabId);
      this.selected.set([]);
    }
  }

  tabLabel(panel: CustomerOffersTab): string {
    return panel === 'pending'
      ? $localize`:@@featureOffers-mobilePending:Pending`
      : $localize`:@@featureOffers-mobileHistory:History`;
  }

  previewCanRespond(detail: CustomerOfferDetailResponse | null): boolean {
    return !!detail && this.canRespond(detail.status);
  }
}
