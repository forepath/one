import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AdminDunningService,
  BillingCapabilitiesFacade,
  type CollectionAvailability,
  type CollectionCase,
  type CollectionCaseView,
  type DunningCaseCounts,
  type DunningCaseListItem,
  type DunningCaseView,
  type DunningOverview,
  type PaginatedCollectionCases,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  type FpcTableState,
  type FpcTableView,
} from '@forepath/shared/frontend/ui-components';
import { finalize, forkJoin } from 'rxjs';

import { formatBillingDate, formatBillingMoney } from '../../billing-format';
import {
  DeliveryChoiceComponent,
  type DeliveryChoice,
} from '../../document-delivery/delivery-choice/delivery-choice.component';
import { getUnnumberedInvoiceLabel } from '../../named-label.util';
import { dbCopyIdItem, DB_DL_RESUME, DB_DL_RETRY, type DbBulkResult } from '../../shared/data-list';
import { dbServerPaging, type DbPageQuery } from '../../shared/server-paging';
import { dunningState } from '../../shared/table-states';
import {
  AdminInvoiceDunningModalComponent,
  type InvoiceDunningForm,
} from '../admin-invoice-dunning-modal/admin-invoice-dunning-modal.component';
import {
  CollectionCaseModalComponent,
  type CollectionCaseForm,
} from '../collection-case-modal/collection-case-modal.component';
import {
  dunningLevelLabel,
  getCollectionStatusLabel,
  getCollectionStatusTone,
  getDunningStatusLabel,
} from '../dunning-labels';
import { DunningLevelsEditorComponent } from '../dunning-levels-editor/dunning-levels-editor.component';
import { dunningErrorMessage, saveDunningBlob } from '../dunning.util';

/** Counters of the Dunning page summary bar. */
export interface DunningCounts {
  due: number;
  active: number;
  paused: number;
  inCollection: number;
  collectionFailed: number;
}

export type DunningSection = 'proposals' | 'cases' | 'collection' | 'levels';

export const DUNNING_SECTIONS: readonly DunningSection[] = ['proposals', 'cases', 'collection', 'levels'];

const INVOICES_PAGE = '/administration/billing';

/** Invoice search link of the admin invoices page. */
export function dunningInvoiceLink(invoiceNumber: string | null | undefined): string {
  return invoiceNumber ? `${INVOICES_PAGE}?inv-q=${encodeURIComponent(invoiceNumber)}` : INVOICES_PAGE;
}

/**
 * Dunning (Administration, admins and managers): proposals to release, dunning cases, collection cases and the
 * dunning levels, with counters of the views. Modes, interest and thresholds live in the settings.
 */
@Component({
  selector: 'framework-admin-dunning-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AdminInvoiceDunningModalComponent,
    CollectionCaseModalComponent,
    DeliveryChoiceComponent,
    DunningLevelsEditorComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
    FpcItemCardComponent,
  ],
  templateUrl: './admin-dunning-page.component.html',
})
export class AdminDunningPageComponent implements OnInit {
  private readonly service = inject(AdminDunningService);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureAdminDunning-title:Dunning`;
  readonly releaseLabel = $localize`:@@featureAdminDunning-release:Release notices`;
  readonly proposalsLabel = $localize`:@@featureAdminDunning-tabProposals:Proposals`;
  readonly casesLabel = $localize`:@@featureAdminDunning-tabCases:Cases`;
  readonly collectionLabel = $localize`:@@featureAdminDunning-tabCollection:Collection`;
  readonly proposalSearchPlaceholder = $localize`:@@featureAdminDunning-searchProposals:Search proposals`;
  readonly caseSearchPlaceholder = $localize`:@@featureAdminDunning-searchCases:Search dunning cases`;
  readonly collectionSearchPlaceholder = $localize`:@@featureAdminDunning-searchCollection:Search collection cases`;
  readonly caseSearchTitle = $localize`:@@featureAdminDunning-searchCasesTitle:Invoice number, customer name, company or email`;
  readonly collectionSearchTitle = $localize`:@@featureAdminDunning-searchCollectionTitle:Case or invoice number, customer, agency or the agency's case reference`;

  readonly postalAvailable = toSignal(this.capabilities.postalDeliveryAvailable$, { initialValue: false });

  readonly section = signal<DunningSection>('proposals');
  readonly overview = signal<DunningOverview | null>(null);
  readonly overviewError = signal<string | null>(null);
  /** Counters of the summary bar (list totals; null until loaded). */
  readonly counts = signal<DunningCounts | null>(null);
  readonly notice = signal<DbBulkResult | null>(null);

  // Proposals (view=due) and cases.
  readonly caseView = signal<DunningCaseView>('active');
  readonly proposals = signal<DunningCaseListItem[]>([]);
  readonly proposalsTotal = signal(0);
  readonly proposalsLoading = signal(false);
  readonly proposalsError = signal<string | null>(null);
  readonly selectedProposals = signal<readonly string[]>([]);
  readonly cases = signal<DunningCaseListItem[]>([]);
  readonly casesTotal = signal(0);
  readonly casesLoading = signal(false);
  readonly casesError = signal<string | null>(null);

  // Collection.
  readonly collectionView = signal<CollectionCaseView>('open');
  readonly collectionCases = signal<CollectionCase[]>([]);
  readonly collectionTotal = signal(0);
  readonly collectionLoading = signal(false);
  readonly collectionError = signal<string | null>(null);
  readonly collectionAvailability = signal<CollectionAvailability | null>(null);

  // Release dialog.
  readonly releaseOpen = signal(false);
  readonly releasing = signal(false);
  releaseChannel: DeliveryChoice = 'email';

  // Modals.
  readonly dunningModalOpen = signal(false);
  readonly dunningModalInvoiceId = signal<string | null>(null);
  readonly dunningModalLabel = signal('');
  readonly dunningModalUserId = signal<string | null>(null);
  readonly dunningModalStart = signal<InvoiceDunningForm | null>(null);
  readonly collectionModalOpen = signal(false);
  readonly collectionModalCaseId = signal<string | null>(null);
  readonly collectionModalStart = signal<CollectionCaseForm | null>(null);

  readonly caseViews: FpcTableView[] = [
    { id: 'active', name: getDunningStatusLabel('active') },
    { id: 'paused', name: getDunningStatusLabel('paused') },
    { id: 'in_collection', name: getDunningStatusLabel('in_collection') },
    { id: 'closed', name: getDunningStatusLabel('closed') },
    { id: 'all', name: $localize`:@@featureAdminDunning-viewAll:All` },
  ];
  readonly collectionViews: FpcTableView[] = [
    { id: 'open', name: $localize`:@@featureAdminDunning-viewOpen:Open` },
    { id: 'pending', name: getCollectionStatusLabel('pending') },
    { id: 'submitted', name: getCollectionStatusLabel('submitted') },
    { id: 'failed', name: getCollectionStatusLabel('failed') },
    { id: 'closed', name: getCollectionStatusLabel('closed') },
    { id: 'all', name: $localize`:@@featureAdminDunning-viewAll:All` },
  ];

  readonly proposalPaging = dbServerPaging(
    (query) => {
      if (untracked(this.section) === 'proposals') this.loadProposals(query);
    },
    { url: 'prop-' },
  );
  readonly casePaging = dbServerPaging(
    (query) => {
      if (untracked(this.section) === 'cases') this.loadCases(query);
    },
    { url: 'case-', filters: () => [this.caseView()] },
  );
  readonly collectionPaging = dbServerPaging(
    (query) => {
      if (untracked(this.section) === 'collection') this.loadCollection(query);
    },
    { url: 'col-', filters: () => [this.collectionView()] },
  );

  readonly dunningOff = computed(() => this.overview()?.mode === 'off');

  /** Proposals the release issues a notice for (handover proposals go through "Hand over"). */
  readonly releaseTargets = computed(() => {
    const selected = new Set(this.selectedProposals());

    return this.proposals().filter((row) => selected.has(row.invoiceId) && row.nextStep === 'notice');
  });

  readonly proposalColumns: FpcTableColumn<DunningCaseListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@featureAdminDunning-colStatus:Status`,
      type: 'state',
      state: (row) => this.caseState(row),
    },
    {
      id: 'invoice',
      label: $localize`:@@featureAdminDunning-colInvoice:Invoice`,
      value: (row) => row.invoiceNumber ?? getUnnumberedInvoiceLabel(),
      required: true,
      priority: 1,
    },
    {
      id: 'customer',
      label: $localize`:@@featureAdminDunning-colCustomer:Customer`,
      value: (row) => row.customerName ?? '',
      priority: 1,
    },
    {
      id: 'next',
      label: $localize`:@@featureAdminDunning-colNextStep:Next step`,
      value: (row) => this.nextStepLabel(row),
      priority: 1,
    },
    {
      id: 'dueOn',
      label: $localize`:@@featureAdminDunning-colDueOn:Due on`,
      value: (row) => row.nextActionOn ?? '',
      priority: 2,
    },
    {
      id: 'principal',
      label: $localize`:@@featureAdminDunning-colPrincipal:Open amount`,
      value: (row) => formatBillingMoney(row.principalDue, row.currency),
      align: 'end',
      priority: 2,
    },
    {
      id: 'charges',
      label: $localize`:@@featureAdminDunning-colCharges:Open charges`,
      value: (row) => formatBillingMoney(row.chargesOpen, row.currency),
      align: 'end',
      priority: 3,
    },
  ];

  readonly caseColumns: FpcTableColumn<DunningCaseListItem>[] = [
    ...this.proposalColumns.slice(0, 3),
    {
      id: 'level',
      label: $localize`:@@featureAdminDunning-colLevel:Level`,
      value: (row) => `${row.level} / ${row.levelCount}`,
      priority: 1,
    },
    {
      id: 'nextAction',
      label: $localize`:@@featureAdminDunning-colNextAction:Next action`,
      value: (row) => row.nextActionOn ?? row.pausedUntil ?? '',
      priority: 2,
    },
    ...this.proposalColumns.slice(5),
  ];

  readonly collectionColumns: FpcTableColumn<CollectionCase>[] = [
    {
      id: 'status',
      label: $localize`:@@featureAdminDunning-colStatus:Status`,
      type: 'state',
      state: (row) => this.collectionState(row),
    },
    {
      id: 'number',
      label: $localize`:@@featureAdminDunning-colCase:Case`,
      value: (row) => row.number,
      required: true,
      priority: 1,
    },
    {
      id: 'invoice',
      label: $localize`:@@featureAdminDunning-colInvoice:Invoice`,
      value: (row) => row.invoiceNumber ?? '',
      priority: 1,
    },
    {
      id: 'customer',
      label: $localize`:@@featureAdminDunning-colCustomer:Customer`,
      value: (row) => row.customerName ?? '',
      priority: 1,
    },
    {
      id: 'agency',
      label: $localize`:@@featureAdminDunning-colAgency:Agency`,
      value: (row) => row.agencyName ?? row.provider,
      priority: 2,
    },
    {
      id: 'handedOver',
      label: $localize`:@@featureAdminDunning-colHandedOver:Handed over`,
      value: (row) => row.handedOverAt,
      priority: 2,
    },
    {
      id: 'claim',
      label: $localize`:@@featureAdminDunning-colClaim:Claim`,
      value: (row) => formatBillingMoney(row.principalAmount + row.chargesAmount, row.currency),
      align: 'end',
      priority: 2,
    },
    {
      id: 'recovered',
      label: $localize`:@@featureAdminDunning-colRecovered:Recovered`,
      value: (row) => formatBillingMoney(row.recoveredAmount, row.currency),
      align: 'end',
      priority: 3,
    },
  ];

  readonly invoiceLink = (row: DunningCaseListItem): string => dunningInvoiceLink(row.invoiceNumber);
  /** One case per invoice: rows are keyed by invoice (the release takes invoice ids). */
  readonly proposalRowId = (row: DunningCaseListItem): string => row.invoiceId;

  readonly proposalMenu = (row: DunningCaseListItem): FpcMenuItem[] => [
    row.nextStep === 'handover'
      ? { id: 'handover', label: this.handOverLabel, icon: 'briefcase' }
      : { id: 'issue', label: this.issueLabel, icon: 'envelope-exclamation' },
    { id: 'pause', label: this.pauseLabel, icon: 'pause-circle' },
    { id: 'dunning', label: this.detailsLabel, icon: 'card-list', dividerBefore: true },
    { id: 'open-invoice', label: this.openInvoiceLabel, icon: 'receipt' },
    dbCopyIdItem(),
  ];

  readonly caseMenu = (row: DunningCaseListItem): FpcMenuItem[] => {
    const open = row.status === 'active' || row.status === 'paused';
    const menu: FpcMenuItem[] = [{ id: 'dunning', label: this.detailsLabel, icon: 'card-list' }];

    if (row.status === 'active' && row.level < row.levelCount) {
      menu.push({ id: 'issue', label: this.issueLabel, icon: 'envelope-exclamation' });
    }

    if (row.status === 'active') menu.push({ id: 'pause', label: this.pauseLabel, icon: 'pause-circle' });

    if (row.status === 'paused') menu.push({ id: 'resume', label: DB_DL_RESUME, icon: 'play-circle' });

    if (open && row.chargesOpen > 0) menu.push({ id: 'waive', label: this.waiveLabel, icon: 'eraser' });

    if (open && row.level > 0) {
      menu.push({
        id: 'handover',
        label: this.handOverLabel,
        icon: 'briefcase',
        disabled: this.overview()?.collection.available === false,
      });
    }

    if (row.collectionCaseId) {
      menu.push({ id: 'collection', label: this.collectionCaseLabel, icon: 'briefcase', dividerBefore: true });
    }

    menu.push(
      { id: 'open-invoice', label: this.openInvoiceLabel, icon: 'receipt', dividerBefore: !row.collectionCaseId },
      dbCopyIdItem(),
    );

    return menu;
  };

  readonly collectionMenu = (row: CollectionCase): FpcMenuItem[] => {
    const closed = row.status === 'closed';

    return [
      { id: 'open', label: this.detailsLabel, icon: 'card-list' },
      { id: 'payout', label: this.recordPayoutLabel, icon: 'cash-coin', disabled: closed },
      { id: 'close', label: this.closeCaseLabel, icon: 'check2-square', disabled: closed },
      { id: 'note', label: this.addNoteLabel, icon: 'chat-left-text' },
      {
        id: 'retry',
        label: DB_DL_RETRY,
        icon: 'arrow-clockwise',
        disabled: !['failed', 'pending'].includes(row.status),
      },
      {
        id: 'file-pdf',
        label: this.caseFilePdfLabel,
        icon: 'file-earmark-pdf',
        disabled: !row.hasCaseFile,
        dividerBefore: true,
      },
      { id: 'file-json', label: this.caseFileJsonLabel, icon: 'filetype-json', disabled: !row.hasCaseFile },
      { id: 'open-invoice', label: this.openInvoiceLabel, icon: 'receipt', dividerBefore: true },
      dbCopyIdItem(),
    ];
  };

  private readonly issueLabel = $localize`:@@featureAdminDunning-issue:Issue next notice`;
  private readonly pauseLabel = $localize`:@@featureAdminDunning-pause:Pause`;
  private readonly waiveLabel = $localize`:@@featureAdminDunning-waive:Waive charges`;
  private readonly handOverLabel = $localize`:@@featureAdminDunning-handOver:Hand over to collection`;
  private readonly detailsLabel = $localize`:@@featureAdminDunning-details:Notices and details`;
  private readonly openInvoiceLabel = $localize`:@@featureAdminDunning-openInvoice:Open in invoices`;
  private readonly collectionCaseLabel = $localize`:@@featureAdminDunning-collectionCase:Collection case`;
  private readonly recordPayoutLabel = $localize`:@@featureAdminDunning-recordPayout:Record payout`;
  private readonly closeCaseLabel = $localize`:@@featureAdminDunning-closeCase:Close case`;
  private readonly addNoteLabel = $localize`:@@featureAdminDunning-addNote:Add note`;
  private readonly caseFilePdfLabel = $localize`:@@featureAdminDunning-caseFilePdf:Case file (PDF)`;
  private readonly caseFileJsonLabel = $localize`:@@featureAdminDunning-caseFileJson:Case file (JSON)`;

  constructor() {
    // A section switch loads the shown list's current page (hidden lists do not query).
    let first = true;

    effect(() => {
      const section = this.section();

      if (first) {
        first = false;

        return;
      }

      untracked(() => this.reloadSection(section));
    });

    // Closing a deep-linked collection case drops the parameter (a refresh does not reopen it).
    effect(() => {
      if (!this.collectionModalOpen()) untracked(() => this.clearCaseQueryParam());
    });
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const section = params.get('section') as DunningSection | null;

      this.section.set(section && DUNNING_SECTIONS.includes(section) ? section : 'proposals');
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const caseId = params.get('case');

      if (caseId) this.openCollectionCase(caseId, null);
    });
    this.loadOverview();
    this.loadCounts();
  }

  /** Summary card value: the count, or a dash while loading. */
  countValue(count: number | undefined): string {
    return count === undefined ? '-' : String(count);
  }

  onSectionChange(id: string | null): void {
    const section = id as DunningSection | null;

    if (!section || section === this.section() || !DUNNING_SECTIONS.includes(section)) return;

    void this.router.navigate(['/administration/dunning', section]);
  }

  onCaseViewSelect(view: FpcTableView): void {
    this.caseView.set(view.id as DunningCaseView);
  }

  onCollectionViewSelect(view: FpcTableView): void {
    this.collectionView.set(view.id as CollectionCaseView);
  }

  formatDate(value: string | null | undefined): string {
    return formatBillingDate(value ?? null);
  }

  nextStepLabel(row: DunningCaseListItem): string {
    if (row.nextStep === 'handover') return $localize`:@@featureAdminDunning-stepHandover:Collection handover`;

    if (row.nextStep === 'notice') return dunningLevelLabel(row.level + 1);

    return '';
  }

  caseState(row: DunningCaseListItem): FpcTableState | null {
    return dunningState(row.status);
  }

  collectionState(row: CollectionCase): FpcTableState {
    const icons: Record<string, string> = {
      pending: 'hourglass-split',
      submitted: 'send-check',
      failed: 'x-circle-fill',
      closed: 'check2-circle',
    };

    return {
      label: getCollectionStatusLabel(row.status),
      tone: getCollectionStatusTone(row.status),
      icon: icons[row.status],
    };
  }

  onCaseAction(row: DunningCaseListItem, action: string): void {
    switch (action) {
      case 'dunning':
        this.openDunning(row, null);
        break;
      case 'issue':
      case 'pause':
      case 'waive':
      case 'handover':
        this.openDunning(row, action);
        break;
      case 'resume':
        this.resume(row);
        break;
      case 'collection':
        if (row.collectionCaseId) {
          void this.router.navigate(['/administration/dunning', 'collection'], {
            queryParams: { case: row.collectionCaseId },
          });
        }

        break;
      case 'open-invoice':
        void this.router.navigateByUrl(this.invoiceLink(row));
        break;
      case 'copy-id':
        fpcCopyText(row.caseId);
        break;
    }
  }

  onCaseActivate(row: DunningCaseListItem): void {
    this.openDunning(row, null);
  }

  onCollectionAction(row: CollectionCase, action: string): void {
    switch (action) {
      case 'open':
        this.openCollectionCase(row.id, null);
        break;
      case 'payout':
      case 'close':
      case 'note':
        this.openCollectionCase(row.id, action);
        break;
      case 'retry':
        this.service
          .retrySubmission(row.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.notice.set({
                tone: 'success',
                message: $localize`:@@featureAdminDunning-retried:The case was submitted again.`,
              });
              this.collectionPaging.reload();
              this.loadCounts();
            },
            error: (error) => this.notice.set({ tone: 'danger', message: dunningErrorMessage(error) }),
          });
        break;
      case 'file-pdf':

      case 'file-json': {
        const kind = action === 'file-pdf' ? 'pdf' : 'json';

        this.service
          .downloadCaseFile(row.id, kind)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (blob) => saveDunningBlob(blob, `${row.number}.${kind}`),
            error: (error) => this.notice.set({ tone: 'danger', message: dunningErrorMessage(error) }),
          });
        break;
      }

      case 'open-invoice':
        void this.router.navigateByUrl(dunningInvoiceLink(row.invoiceNumber));
        break;
      case 'copy-id':
        fpcCopyText(row.id);
        break;
    }
  }

  openRelease(): void {
    if (this.releaseTargets().length === 0) return;

    this.releaseChannel = 'email';
    this.releaseOpen.set(true);
  }

  /** Issues the next notice of every selected proposal (per-invoice results). */
  release(): void {
    const targets = this.releaseTargets();

    if (targets.length === 0) return;

    this.releasing.set(true);
    this.service
      .releaseProposals({
        invoiceIds: targets.map((row) => row.invoiceId),
        channel: this.releaseChannel === 'none' ? 'none' : 'email',
      })
      .pipe(
        finalize(() => {
          this.releasing.set(false);
          this.releaseOpen.set(false);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ results }) => {
          const issued = results.filter((result) => !result.error).length;
          const failed = results.filter((result) => !!result.error);
          const errors = failed
            .map((result) => {
              const row = targets.find((target) => target.invoiceId === result.invoiceId);

              return `${row?.invoiceNumber ?? result.invoiceId}: ${result.error}`;
            })
            .join('; ');

          this.notice.set(
            failed.length === 0
              ? {
                  tone: 'success',
                  message: $localize`:@@featureAdminDunning-released:${issued}:count: notices issued.`,
                }
              : {
                  tone: issued > 0 ? 'warning' : 'danger',
                  message: $localize`:@@featureAdminDunning-releasedPartly:${issued}:count: notices issued, ${failed.length}:failed: failed (${errors}:errors:).`,
                },
          );
          this.selectedProposals.set([]);
          this.proposalPaging.reload();
          this.loadCounts();
        },
        error: (error) => this.notice.set({ tone: 'danger', message: dunningErrorMessage(error) }),
      });
  }

  onDunningChanged(): void {
    this.reloadSection(this.section());
    this.loadCounts();
  }

  onCollectionChanged(): void {
    this.collectionPaging.reload();
    this.loadCounts();
  }

  private clearCaseQueryParam(): void {
    if (this.route.snapshot.queryParamMap.get('case')) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { case: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  onLevelsSaved(): void {
    this.loadOverview();
  }

  private openDunning(row: DunningCaseListItem, form: InvoiceDunningForm | null): void {
    this.dunningModalInvoiceId.set(row.invoiceId);
    this.dunningModalUserId.set(row.userId);
    this.dunningModalLabel.set(row.invoiceNumber ?? getUnnumberedInvoiceLabel());
    this.dunningModalStart.set(form);
    this.dunningModalOpen.set(true);
  }

  private openCollectionCase(caseId: string, form: CollectionCaseForm | null): void {
    this.collectionModalCaseId.set(caseId);
    this.collectionModalStart.set(form);
    this.collectionModalOpen.set(true);
  }

  private resume(row: DunningCaseListItem): void {
    this.service
      .resume(row.invoiceId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.notice.set({ tone: 'success', message: $localize`:@@featureAdminDunning-resumed:Dunning resumed.` });
          this.reloadSection(this.section());
          this.loadCounts();
        },
        error: (error) => this.notice.set({ tone: 'danger', message: dunningErrorMessage(error) }),
      });
  }

  private reloadSection(section: DunningSection): void {
    if (section === 'proposals') this.proposalPaging.reload();
    else if (section === 'cases') this.casePaging.reload();
    else if (section === 'collection') this.collectionPaging.reload();
  }

  /** Counters of the summary bar: one-row pages of both lists, only their tenant-wide counts are used. */
  private loadCounts(): void {
    forkJoin({
      cases: this.service.listCases({ limit: 1 }),
      collection: this.service.listCollectionCases({ limit: 1 }),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ cases, collection }) => {
          this.applyCaseCounts(cases.counts);
          this.applyCollectionCounts(collection.counts);
        },
        // Counters are secondary: the lists report load errors themselves.
        error: () => undefined,
      });
  }

  /** Dunning case totals (from any case list response). */
  private applyCaseCounts(counts: DunningCaseCounts | undefined): void {
    if (!counts) return;

    this.counts.update((current) => ({
      collectionFailed: current?.collectionFailed ?? 0,
      due: counts.due,
      active: counts.active,
      paused: counts.paused,
      inCollection: counts.in_collection,
    }));
  }

  /** Collection case totals (from any collection list response). */
  private applyCollectionCounts(counts: PaginatedCollectionCases['counts']): void {
    if (!counts) return;

    this.counts.update((current) => ({
      due: current?.due ?? 0,
      active: current?.active ?? 0,
      paused: current?.paused ?? 0,
      inCollection: current?.inCollection ?? 0,
      collectionFailed: counts.failed ?? 0,
    }));
  }

  private loadOverview(): void {
    this.service
      .getOverview()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.overview.set(overview);
          this.overviewError.set(null);
        },
        error: (error) => this.overviewError.set(dunningErrorMessage(error)),
      });
  }

  private loadProposals({ search, page, pageSize }: DbPageQuery): void {
    this.proposalsLoading.set(true);
    this.service
      .listCases({ view: 'due', search, limit: pageSize, offset: (page - 1) * pageSize })
      .pipe(
        finalize(() => this.proposalsLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => {
          this.proposals.set(response.items);
          this.applyCaseCounts(response.counts);
          this.proposalsTotal.set(response.total);
          this.proposalsError.set(null);
        },
        error: (error) => this.proposalsError.set(dunningErrorMessage(error)),
      });
  }

  private loadCases({ search, page, pageSize }: DbPageQuery): void {
    this.casesLoading.set(true);
    this.service
      .listCases({ view: untracked(this.caseView), search, limit: pageSize, offset: (page - 1) * pageSize })
      .pipe(
        finalize(() => this.casesLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => {
          this.cases.set(response.items);
          this.applyCaseCounts(response.counts);
          this.casesTotal.set(response.total);
          this.casesError.set(null);
        },
        error: (error) => this.casesError.set(dunningErrorMessage(error)),
      });
  }

  private loadCollection({ search, page, pageSize }: DbPageQuery): void {
    this.collectionLoading.set(true);
    this.service
      .listCollectionCases({
        view: untracked(this.collectionView),
        search,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      })
      .pipe(
        finalize(() => this.collectionLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => {
          this.collectionCases.set(response.items);
          this.applyCollectionCounts(response.counts);
          this.collectionTotal.set(response.total);
          this.collectionAvailability.set(response.availability);
          this.collectionError.set(null);
        },
        error: (error) => this.collectionError.set(dunningErrorMessage(error)),
      });
  }
}
