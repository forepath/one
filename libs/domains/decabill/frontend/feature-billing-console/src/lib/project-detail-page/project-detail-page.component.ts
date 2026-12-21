import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterModule } from '@angular/router';
import {
  AdminBillingService,
  AdminProjectsService,
  AdminVehiclesService,
  type VehicleTrip,
  BillingCapabilitiesFacade,
  ProjectBoardSocketFacade,
  ProjectTimeEntriesFacade,
  ProjectTimeEntriesService,
  ProjectsFacade,
  ProjectsService,
  computeLineTotalsFromRate,
  rateForTaxCategory,
  type AdminProjectDetailResponse,
  type BillProjectTimeDto,
  type BillProjectTimeResponse,
  type InventoryArticle,
  type ManualInvoiceLineItemDto,
  type PaginatedProjectTripsResponse,
  type ProjectPricingModel,
  type ProjectResponse,
  type ProjectSummaryResponse,
  type ProjectTimeEntryResponse,
  type ProjectTripResponse,
  type ProjectUnbilledTimeBoundsResponse,
  type SubscriptionResponse,
  type TaxPreviewRates,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade, AuthService, type UserResponseDto } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueListComponent,
  type FpcKeyValueItem,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcProgressComponent,
  FpcSpinnerComponent,
  type FpcProgressSegment,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcSummaryCardValueDirective,
  FpcTabComponent,
  FpcTabGroupComponent,
  fpcRunBulk,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcDatePipe,
  FpcMoneyPipe,
  FpcBadgeComponent,
  FpcFormTextDirective,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import {
  filter,
  finalize,
  firstValueFrom,
  map,
  startWith,
  switchMap,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  take,
} from 'rxjs';
import type { Observable, Subscription } from 'rxjs';

import { BillingAdminSubscriptionSelectComponent } from '../billing-admin-subscription-select/billing-admin-subscription-select.component';
import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';
import { billingLocale, formatBillingClockRange, formatBillingMoney } from '../billing-format';
import { hideBillingModal, showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import { formatProjectHourlyRate, isProjectTimeEntryBilled } from '../billing-status-labels';
import {
  DeliveryChoiceComponent,
  type DeliveryChoice,
} from '../document-delivery/delivery-choice/delivery-choice.component';
import { DocumentNoteFieldComponent } from '../document-note/document-note-field/document-note-field.component';
import { documentNoteToInput } from '../document-note/document-note.util';
import { LinkedDocumentsComponent } from '../documents/linked-documents/linked-documents.component';
import { InventoryArticleSelectComponent } from '../inventory/inventory-article-select/inventory-article-select.component';
import {
  applyInventoryArticlePrefill,
  hasValidInventoryPosition,
  inventoryPositionPayload,
  type InvoicePositionType,
} from '../inventory-line-prefill.util';
import { requiredNumberInput } from '../optional-number-input.util';
import { PricingTotalsSummaryComponent } from '../pricing-totals-summary/pricing-totals-summary.component';
import { buildPricingTotalsSummary, type PricingTotalsSummary } from '../pricing-totals-summary/pricing-totals.util';
import { projectBoardViewState, type ProjectBoardView } from '../project-board/project-board-view';
import { ProjectBoardComponent } from '../project-board/project-board.component';
import { ProjectMilestonesPanelComponent } from '../project-milestones-panel/project-milestones-panel.component';
import { ProjectStatisticsComponent } from '../project-statistics/project-statistics.component';
import {
  computeProjectMilestonesCompleteProgress,
  computeProjectOpenDoneProgress,
  computeProjectTargetHoursProgress,
  computeProjectTicketsDoneProgress,
  formatProjectTargetHoursDuration,
  hasProjectTargetHours,
  type ProjectSummaryProgressBar,
} from '../project-summary-progress.utils';
import { dbBulkSummary, dbCopyIdItem, DB_DL_EDIT, DB_DL_DELETE, DB_DL_VOID } from '../shared/data-list';
import { watchMutationFeedback } from '../shared/mutation-feedback';
import { timeEntryBillingState } from '../shared/table-states';
import { VehicleTripFormComponent } from '../vehicles/vehicle-trip-form/vehicle-trip-form.component';
import { VehicleVoidDialogComponent } from '../vehicles/vehicle-void-dialog/vehicle-void-dialog.component';

import {
  isProjectDetailTab,
  isProjectDetailTabAllowed,
  parseProjectDetailTab,
  type ProjectDetailTab,
} from './project-detail-tabs';

type ProjectViewMode = 'admin' | 'customer';

/** Accounts that can be booked as the employee of a time entry (validated by the API as well). */
const TIME_ENTRY_EMPLOYEE_ROLES: readonly string[] = ['admin', 'manager'];

interface BillTimeFormLineItem extends ManualInvoiceLineItemDto {
  taxCategory: 'standard' | 'reduced';
  /** `article`: issuing the invoice raises an inventory withdrawal request for the quantity. */
  positionType: InvoicePositionType;
}

@Component({
  selector: 'framework-project-detail-page',
  standalone: true,
  imports: [
    LinkedDocumentsComponent,
    VehicleTripFormComponent,
    VehicleVoidDialogComponent,
    DeliveryChoiceComponent,
    FpcFormTextDirective,
    FpcBadgeComponent,
    FpcButtonGroupComponent,
    FpcMoneyPipe,
    FpcDatePipe,
    CommonModule,
    FormsModule,
    RouterModule,
    ProjectBoardComponent,
    ProjectMilestonesPanelComponent,
    ProjectStatisticsComponent,
    BillingAdminSubscriptionSelectComponent,
    BillingAdminUserSelectComponent,
    InventoryArticleSelectComponent,
    DocumentNoteFieldComponent,
    PricingTotalsSummaryComponent,
    FpcAlertComponent,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcSummaryCardValueDirective,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueListComponent,
    FpcItemCardComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcTableCellDirective,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcProgressComponent,
  ],
  templateUrl: './project-detail-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './project-detail-page.component.scss',
})
export class ProjectDetailPageComponent implements OnInit {
  @ViewChild('billTimeSubscriptionSelect')
  private billTimeSubscriptionSelect?: BillingAdminSubscriptionSelectComponent;

  readonly createTimeModalOpen = signal(false);
  readonly editTimeModalOpen = signal(false);
  readonly deleteTimeModalOpen = signal(false);
  readonly billTimeModalOpen = signal(false);
  readonly effortReportModalOpen = signal(false);
  /** Report of the work and travel of a range (time entries and business trips). */
  readonly effortReportLabel = $localize`:@@featureProjectDetail-effortReport:Effort report`;

  protected readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly projectsFacade = inject(ProjectsFacade);
  private readonly projectsService = inject(ProjectsService);
  private readonly adminProjectsService = inject(AdminProjectsService);
  private readonly adminVehiclesService = inject(AdminVehiclesService);
  private readonly adminBillingService = inject(AdminBillingService);
  private readonly capabilitiesFacade = inject(BillingCapabilitiesFacade);
  /** Letters can be sent (postal provider configured for the tenant). */
  readonly postalAvailable = toSignal(this.capabilitiesFacade.postalDeliveryAvailable$, { initialValue: false });
  private readonly timeEntriesFacade = inject(ProjectTimeEntriesFacade);
  private readonly socketFacade = inject(ProjectBoardSocketFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly authService = inject(AuthService);

  readonly isAdminView = signal(false);
  readonly trackedTimeProgressAriaLabel = $localize`:@@featureProjectDetail-trackedWorkProgressAria:Tracked work progress`;
  readonly backToProjectsLabel = $localize`:@@featureProjectDetail-backToProjects:Back to projects`;
  readonly customerReferenceLabel = $localize`:@@featureProjectDetail-customerReference:Customer reference`;

  assigneeLabel(email: string): string {
    return $localize`:@@featureProjectDetail-assigneeTitle:Assignee: ${email}:email:`;
  }

  readonly trackedTimeLabel = $localize`:@@featureProjectDetail-trackedWork:Tracked work`;
  readonly unbilledTimeLabel = $localize`:@@featureProjectDetail-unbilledWork:Unbilled work`;
  readonly openBillableLabel = $localize`:@@featureProjectDetail-openBillable:Open billable`;
  readonly openMilestonesLabel = $localize`:@@featureProjectDetail-openMilestones:Open milestones`;
  readonly completedMilestonesLabel = $localize`:@@featureProjectDetail-completedMilestones:Completed milestones`;
  readonly openTicketsLabel = $localize`:@@featureProjectDetail-openTickets:Open tickets`;
  readonly completedTicketsLabel = $localize`:@@featureProjectDetail-completedTickets:Completed tickets`;
  readonly unbilledTravelLabel = $localize`:@@featureProjectDetail-unbilledTravel:Unbilled travel`;
  readonly billEffortLabel = $localize`:@@featureProjectDetail-billEffort:Bill effort`;
  readonly openLogbookLabel = $localize`:@@featureProjectDetail-openLogbook:Open in the logbook`;
  readonly recordTripLabel = $localize`:@@featureProjectDetail-recordTrip:Record trip`;
  readonly tripFormOpen = signal(false);
  readonly tripFormTrip = signal<VehicleTrip | null>(null);
  readonly tripsLabel = $localize`:@@featureProjectDetail-trips:Business trips`;

  readonly selectedProject$ = this.projectsFacade.selectedProject$;
  readonly summary$ = this.projectsFacade.summary$;
  readonly loadingDetail$ = this.projectsFacade.loadingDetail$;
  readonly loadingSummary$ = this.projectsFacade.loadingSummary$;
  readonly billing$ = this.projectsFacade.billing$;
  readonly lastBillResult$ = this.projectsFacade.lastBillResult$;
  /** Success message of the last bill effort run that the user closed (hidden until the next run). */
  readonly error$ = this.projectsFacade.error$;
  /** Failure of the last bill effort run (inline in the bill dialog). */
  readonly billError$ = this.projectsFacade.mutationError$;

  readonly timeEntries$ = this.timeEntriesFacade.entries$;
  readonly timeLoading$ = this.timeEntriesFacade.loading$;
  readonly timeSaving$ = this.timeEntriesFacade.saving$;
  readonly timeError$ = this.timeEntriesFacade.error$;
  readonly timeMutationError$ = this.timeEntriesFacade.mutationError$;
  private readonly timeEntriesService = inject(ProjectTimeEntriesService);
  readonly timeEntries = toSignal(this.timeEntriesFacade.entries$, { initialValue: [] as ProjectTimeEntryResponse[] });
  readonly timeLoading = toSignal(this.timeEntriesFacade.loading$, { initialValue: false });
  readonly timeError = toSignal(this.timeEntriesFacade.error$, { initialValue: null });
  readonly timeTotal = toSignal(this.timeEntriesFacade.total$, { initialValue: 0 });
  /** Server paging of the time entries (built-in pager of the nested table; replace-page). */
  readonly timePage = signal(1);
  readonly timePageSize = signal(25);
  /** Project whose Time tab is open (`null` on other tabs): the paging effect loads its current page. */
  private readonly timeProjectId = signal<string | null>(null);
  /** Search strip of the time entries (DB-12): description / ticket title, server-side, debounced. */
  readonly timeSearch = signal('');
  private readonly timeSearchDebounced = toSignal(
    toObservable(this.timeSearch).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  private readonly loadTimePage = effect(() => {
    const projectId = this.timeProjectId();
    const page = this.timePage();
    const pageSize = this.timePageSize();
    const search = this.timeSearchDebounced();

    if (projectId) untracked(() => this.timeEntriesFacade.load(projectId, page, pageSize, search));
  });
  readonly searchTimeEntriesLabel = $localize`:@@featureProjectDetail-searchTimeEntries:Search time entries`;

  readonly timeEntriesLabel = $localize`:@@featureProjectDetail-timeEntries:Time entries`;
  readonly deleteTimeLabel = $localize`:@@featureProjectDetail-deleteTime:Delete`;
  readonly timeBulkDeleteTitle = $localize`:@@featureProjectDetail-timeBulkDeleteTitle:Delete time entries?`;

  /** Time entries (one server page): State (billed), entry, date, time, duration; server paging with total. */
  private readonly baseTimeColumns: FpcTableColumn<ProjectTimeEntryResponse>[] = [
    {
      id: 'billing',
      label: $localize`:@@featureProjectDetail-colBilling:Billing`,
      type: 'state',
      state: (entry) => timeEntryBillingState(isProjectTimeEntryBilled(entry)),
    },
    {
      id: 'entry',
      label: $localize`:@@featureProjectDetail-colEntry:Entry`,
      value: (entry) => this.timeEntryTitle(entry),
      required: true,
      priority: 1,
    },
    {
      id: 'date',
      label: $localize`:@@featureProjectDetail-colDate:Date`,
      value: (entry) => entry.startedAt,
      priority: 1,
    },
    {
      id: 'time',
      label: $localize`:@@featureProjectDetail-colTime:Time`,
      value: (entry) => this.formatTimeEntryClockRange(entry.startedAt, entry.endedAt),
      priority: 2,
    },
    {
      id: 'duration',
      label: $localize`:@@featureProjectDetail-colDuration:Duration`,
      value: (entry) => this.formatMinutes(entry.durationMinutes),
      align: 'end',
      priority: 2,
    },
  ];
  /** Admin view: the employee column (only filled when the hours belong to another account than the recorder). */
  private readonly employeeTimeColumn: FpcTableColumn<ProjectTimeEntryResponse> = {
    id: 'employee',
    label: $localize`:@@featureProjectDetail-colEmployee:Employee`,
    value: (entry) => this.timeEntryEmployeeLabel(entry),
    priority: 2,
  };
  readonly timeColumns = computed<FpcTableColumn<ProjectTimeEntryResponse>[]>(() =>
    this.isAdminView() ? [...this.baseTimeColumns, this.employeeTimeColumn] : this.baseTimeColumns,
  );

  /** Signed-in account: the default employee of new time entries. */
  private readonly signedInUser = toSignal(this.authFacade.user$, { initialValue: null });
  readonly timeEntryEmployeeRoles = TIME_ENTRY_EMPLOYEE_ROLES;
  /** Accounts resolved by id: labels of the employee picker and of the Employee column. */
  readonly knownUsers = signal<Readonly<Record<string, UserResponseDto>>>({});
  readonly knownUserList = computed(() => Object.values(this.knownUsers()));
  private readonly requestedUserIds = new Set<string>();
  private readonly resolveTimeEntryEmployees = effect(() => {
    if (!this.isAdminView()) return;

    const ids = this.timeEntries()
      .filter((entry) => this.hasOtherEmployee(entry))
      .map((entry) => entry.employeeUserId as string);

    untracked(() => this.resolveUsers(ids));
  });

  readonly selectedTimeEntries = signal<readonly string[]>([]);
  readonly confirmTimeBulkDelete = signal(false);
  /** Billed entries are locked: only unbilled ones can be deleted. */
  readonly deletableTimeSelection = computed(() => {
    const ids = new Set(this.selectedTimeEntries());

    return this.timeEntries().filter((entry) => ids.has(entry.id) && this.isTimeEntryEditable(entry));
  });
  readonly timeBulkDeleteMessage = computed(
    () =>
      $localize`:@@featureProjectDetail-timeBulkDeleteMessage:${this.deletableTimeSelection().length}:count: selected unbilled time entries will be deleted. This cannot be undone.`,
  );
  readonly timeRowMenu = (entry: ProjectTimeEntryResponse): FpcMenuItem[] => [
    ...(this.isAdminView() && this.isTimeEntryEditable(entry)
      ? [
          { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
          { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
        ]
      : []),
    dbCopyIdItem(),
  ];

  /** Admin: edit and void (unbilled trips only, like the logbook); everyone: copy the id. */
  readonly tripRowMenu = (trip: ProjectTripResponse): FpcMenuItem[] => [
    ...(this.isAdminView()
      ? [
          { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
          ...(trip.billedAt
            ? []
            : [{ id: 'void', label: DB_DL_VOID, icon: 'slash-circle', danger: true, dividerBefore: true }]),
        ]
      : []),
    dbCopyIdItem(),
  ];

  readonly tripVoidTitle = $localize`:@@featureVehiclesTrips-voidTitle:Void trip`;
  readonly tripVoidMessage = $localize`:@@featureVehiclesTrips-voidMessage:The trip stays in the logbook, marked void with the reason.`;
  readonly tripVoidOpen = signal(false);
  readonly tripVoiding = signal(false);
  readonly tripVoidError = signal<string | null>(null);
  private tripVoidTarget: ProjectTripResponse | null = null;

  /** Business trips (travel) of the project: one server page (admin: fleet logbook, customer: read-only view). */
  readonly trips = signal<ProjectTripResponse[]>([]);
  readonly tripsTotal = signal(0);
  readonly tripsLoading = signal(false);
  readonly tripsError = signal<string | null>(null);
  readonly tripsPage = signal(1);
  readonly tripsPageSize = signal(25);
  /** Project whose Travel tab is open (`null` on other tabs): the paging effect loads its current page. */
  private readonly tripsProjectId = signal<string | null>(null);
  private lastTripsProjectId: string | null = null;
  private tripsRequest?: Subscription;
  private readonly loadTripsPage = effect(() => {
    const projectId = this.tripsProjectId();
    const page = this.tripsPage();
    const pageSize = this.tripsPageSize();

    if (projectId) untracked(() => this.loadTrips(projectId, page, pageSize));
  });

  /** Trips (one server page): State (billed), date, vehicle, route, purpose, distance, duration. */
  readonly tripColumns: FpcTableColumn<ProjectTripResponse>[] = [
    {
      id: 'billing',
      label: $localize`:@@featureProjectDetail-colBilling:Billing`,
      type: 'state',
      state: (trip) => timeEntryBillingState(isProjectTimeEntryBilled(trip)),
    },
    {
      id: 'date',
      label: $localize`:@@featureProjectDetail-colDate:Date`,
      value: (trip) => trip.startedAt,
      required: true,
      priority: 1,
    },
    {
      id: 'vehicle',
      label: $localize`:@@featureProjectDetail-colVehicle:Vehicle`,
      value: (trip) => trip.licensePlate ?? '-',
      priority: 1,
    },
    {
      id: 'route',
      label: $localize`:@@featureProjectDetail-colRoute:Route`,
      value: (trip) => this.tripRoute(trip),
      priority: 2,
    },
    {
      id: 'purpose',
      label: $localize`:@@featureProjectDetail-colPurpose:Purpose`,
      value: (trip) => trip.purpose?.trim() || '-',
      priority: 3,
    },
    {
      id: 'distance',
      label: $localize`:@@featureProjectDetail-colDistance:Distance`,
      value: (trip) => this.formatKm(trip.distanceKm),
      align: 'end',
      priority: 1,
    },
    {
      id: 'duration',
      label: $localize`:@@featureProjectDetail-colDuration:Duration`,
      value: (trip) => this.formatMinutes(trip.durationMinutes),
      align: 'end',
      priority: 2,
    },
  ];

  readonly activeTab = signal<ProjectDetailTab>('board');
  /**
   * Table | Lanes of the board tab, in the page header like the Agenstra tickets board. Same URL `view=` / storage
   * state as the board itself, which follows it.
   */
  private readonly boardView = projectBoardViewState();
  readonly boardViewMode = this.boardView.view;
  readonly viewSwitchLabel = $localize`:@@featureProjectBoard-viewSwitch:View`;
  readonly tableViewLabel = $localize`:@@featureProjectBoard-viewTable:Table view`;
  readonly lanesViewLabel = $localize`:@@featureProjectBoard-viewLanes:Lanes view`;
  projectId = '';
  private loadedProjectKey = '';
  private lastTimeProjectId: string | null = null;

  timeFormStartedAt = '';
  timeFormEndedAt = '';
  timeFormDescription = '';
  /** Employee whose hours these are (empty = the recording account; defaults to the signed-in account). */
  timeFormEmployeeUserId = '';

  editTimeEntryId = '';
  editTimeFormStartedAt = '';
  editTimeFormEndedAt = '';
  editTimeFormDescription = '';
  /** Empty = the recording account (sent as `null`). */
  editTimeFormEmployeeUserId = '';
  timeEntryToDelete: ProjectTimeEntryResponse | null = null;

  billFormFrom = '';
  billFormTo = '';
  effortReportFormFrom = '';
  effortReportFormTo = '';
  effortReportUnbilledOnly = false;
  readonly effortReportSaving = signal(false);
  readonly effortReportError = signal<string | null>(null);
  readonly effortReportBoundsLoading = signal(false);
  billSubscriptionId = '';
  /** Fixed-price projects: optional instalment (empty bills the remaining fixed price). */
  billAmountNet: number | null = null;
  readonly billPricingModel = signal<ProjectPricingModel>('hourly');
  readonly billRemainingPriceNet = signal<number | null>(null);
  private readonly billCurrency = signal('EUR');
  /** Currency of the next bill (frozen by the first bill, else the customer's billing currency). */
  readonly billBillingCurrency = signal<string | null>(null);
  /** Rates of the next bill in its currency; `null` = no exchange rate yet (billing fails), `undefined` = unknown. */
  readonly billRates = signal<ProjectUnbilledTimeBoundsResponse['billingRates']>(undefined);
  readonly billRatesUnavailable = computed(() => this.billRates() === null);
  readonly billRateItems = computed<FpcKeyValueItem[]>(() => {
    const rates = this.billRates();
    const currency = this.billBillingCurrency();

    if (!rates || !currency) return [];

    const items: FpcKeyValueItem[] = [
      {
        key: 'currency',
        label: $localize`:@@featureProjectDetail-billEffortCurrency:Billing currency`,
        value: currency,
        mono: true,
      },
      {
        key: 'hourlyRate',
        label: $localize`:@@featureProjectDetail-billEffortHourlyRate:Hourly rate (net)`,
        value: formatProjectHourlyRate(rates.hourlyRateNet, currency),
      },
    ];

    if (rates.travelPricePerKmNet != null) {
      items.push({
        key: 'travelPerKm',
        label: $localize`:@@featureProjectDetail-billEffortTravelPerKm:Travel per km (net)`,
        value: `${formatBillingMoney(rates.travelPricePerKmNet, currency)} / km`,
      });
    }

    if (rates.travelPricePerHourNet != null) {
      items.push({
        key: 'travelPerHour',
        label: $localize`:@@featureProjectDetail-billEffortTravelPerHour:Travel per hour (net)`,
        value: formatProjectHourlyRate(rates.travelPricePerHourNet, currency),
      });
    }

    if (rates.priceLimitNet != null) {
      items.push({
        key: 'priceLimit',
        label:
          this.billPricingModel() === 'fixed'
            ? $localize`:@@featureProjectDetail-billEffortFixedPrice:Fixed price (net)`
            : $localize`:@@featureProjectDetail-billEffortMaxPrice:Maximum price (net)`,
        value: formatBillingMoney(rates.priceLimitNet, currency),
      });
    }

    return items;
  });
  billCustomLineItems: BillTimeFormLineItem[] = [];
  /** Document note printed on the project invoice. */
  billNote = '';
  /** Email the project invoice (with effort report) to the customer right away. */
  billNotifyCustomer = true;
  /** Bill time with a postal provider: email, letter or invoice not sent yet. */
  billDelivery: DeliveryChoice = 'email';
  readonly billBoundsLoading = signal(false);
  readonly billBoundsEntryCount = signal(0);
  /** Unbilled billable trips of the default range (only reported when the project has a travel price). */
  readonly billBoundsTripCount = signal(0);
  /** The project charges travel (price per km and / or per hour): the travel switch is offered. */
  readonly billHasTravelPrice = signal(false);
  /** Bill the unbilled time entries of the range. */
  billIncludeTime = true;
  /** Bill the unbilled business trips of the range at the project's travel prices. */
  billIncludeTravel = true;
  readonly billTimeSubscriptions = signal<SubscriptionResponse[]>([]);
  readonly billTimeSubscriptionsLoading = signal(false);
  readonly taxRates = signal<TaxPreviewRates>({ standard: 19, reduced: 7 });
  readonly taxCategoryOptions = computed(() => {
    const rates = this.taxRates();

    return [
      { value: 'standard' as const, label: `Standard (${rates.standard}%)` },
      { value: 'reduced' as const, label: `Reduced (${rates.reduced}%)` },
    ];
  });
  private billTimeSubscriptionsRequest?: Subscription;

  setBoardView(view: ProjectBoardView): void {
    if (view !== this.boardViewMode()) this.boardView.set(view);
  }

  ngOnInit(): void {
    this.resetTimeForm();
    this.registerTimeEntryModalCloseWatchers();
    this.registerBillTimeModalCloseWatcher();

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        map(() => this.readProjectContext()),
        startWith(this.readProjectContext()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((context) => {
        const { projectId, viewMode, tab, rawTab } = context;

        if (projectId && rawTab && rawTab !== tab) {
          void this.router.navigate(this.projectTabLink(projectId, viewMode, tab), { replaceUrl: true });

          return;
        }

        this.projectId = projectId;
        this.isAdminView.set(viewMode === 'admin');
        this.activeTab.set(tab);

        if (!projectId) {
          this.loadedProjectKey = '';
          this.timeProjectId.set(null);
          this.socketFacade.disconnect();

          return;
        }

        const loadKey = `${viewMode}:${projectId}`;

        if (loadKey !== this.loadedProjectKey) {
          this.loadedProjectKey = loadKey;

          if (viewMode === 'admin') {
            this.projectsFacade.loadAdminProjectDetail(projectId);
          } else {
            this.projectsFacade.loadProjectDetail(projectId);
            this.projectsFacade.loadProjectSummary(projectId);
          }
        }

        const timeProjectId = tab === 'time' ? projectId : null;

        if (timeProjectId && timeProjectId !== this.lastTimeProjectId) {
          // Another project starts on page 1.
          this.lastTimeProjectId = timeProjectId;
          this.timePage.set(1);
        }

        this.timeProjectId.set(timeProjectId);

        const tripsProjectId = tab === 'travel' ? projectId : null;

        if (tripsProjectId && tripsProjectId !== this.lastTripsProjectId) {
          this.lastTripsProjectId = tripsProjectId;
          this.tripsPage.set(1);
        }

        this.tripsProjectId.set(tripsProjectId);
      });

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        map(() => this.readProjectContext().projectId),
        startWith(this.readProjectContext().projectId),
        map((projectId) => projectId.trim()),
        distinctUntilChanged(),
        switchMap((projectId) => {
          if (!projectId) {
            this.socketFacade.disconnect();

            return EMPTY;
          }

          return this.socketFacade.ensureConnectedAndSetProject(projectId);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  assigneeEmail(project: unknown): string | undefined {
    return (project as AdminProjectDetailResponse | null)?.userEmail;
  }

  setTab(tab: ProjectDetailTab): void {
    if (!this.projectId || tab === this.activeTab() || !isProjectDetailTabAllowed(tab, this.isAdminView())) return;

    void this.router.navigate(this.projectTabLink(this.projectId, this.isAdminView() ? 'admin' : 'customer', tab));
  }

  onProjectTabChange(tabId: string | null): void {
    if (!isProjectDetailTab(tabId)) {
      return;
    }

    this.setTab(tabId);
  }

  tabLabel(tab: ProjectDetailTab): string {
    switch (tab) {
      case 'board':
        return $localize`:@@featureProjectDetail-tabBoard:Board`;
      case 'milestones':
        return $localize`:@@featureProjectDetail-tabMilestones:Milestones`;
      case 'time':
        return $localize`:@@featureProjectDetail-tabWork:Work`;
      case 'travel':
        return $localize`:@@featureProjectDetail-tabTravel:Travel`;
      case 'documents':
        return $localize`:@@featureProjectDetail-tabDocuments:Documents`;
      case 'statistics':
        return $localize`:@@featureProjectDetail-tabStatistics:Statistics`;
    }
  }

  openBillTimeModal(): void {
    if (!this.projectId || !this.isAdminView()) return;

    this.summary$.pipe(take(1)).subscribe((summary) => {
      if (!this.hasUnbilledEffort(summary)) return;

      this.billRemainingPriceNet.set(summary?.remainingPriceNet ?? null);
      this.openBillTimeModalAfterSummaryCheck(summary?.amountCurrency);
    });
  }

  /** `amountCurrency`: currency of the summary amounts (the remaining price of the hints). */
  private openBillTimeModalAfterSummaryCheck(amountCurrency?: string): void {
    if (!this.projectId) return;

    this.projectsFacade.clearError();
    this.resetBillTimeCustomFields();
    this.billBoundsLoading.set(true);
    this.billBoundsEntryCount.set(0);
    this.billBoundsTripCount.set(0);
    this.billBillingCurrency.set(null);
    this.billRates.set(undefined);

    this.selectedProject$.pipe(take(1)).subscribe((project) => {
      const userId = (project as AdminProjectDetailResponse | null)?.userId;

      this.billPricingModel.set(project?.pricingModel ?? 'hourly');
      this.billCurrency.set(amountCurrency ?? project?.currency ?? 'EUR');
      this.billHasTravelPrice.set(this.hasTravelPrice(project));

      if (userId) {
        this.loadBillTimeSubscriptions(userId);
        this.refreshTaxRates(userId);
      } else {
        this.refreshTaxRates();
      }
    });

    this.adminProjectsService.getUnbilledEffortBounds(this.projectId).subscribe({
      next: (bounds) => {
        this.billBoundsEntryCount.set(bounds.entryCount);
        this.billBoundsTripCount.set(bounds.tripCount ?? 0);
        this.billBillingCurrency.set(bounds.billingCurrency ?? null);
        this.billRates.set(bounds.billingRates);

        if (bounds.from && bounds.to) {
          this.billFormFrom = this.toDatetimeLocalValue(new Date(bounds.from));
          this.billFormTo = this.toDatetimeLocalValue(new Date(bounds.to));
        } else {
          this.billFormFrom = '';
          this.billFormTo = '';
        }

        this.billBoundsLoading.set(false);
        showBillingModal(this.billTimeModalOpen);
        queueMicrotask(() => this.billTimeSubscriptionSelect?.reset());
      },
      error: (error: unknown) => {
        this.billBoundsLoading.set(false);
        this.notify.error(error, { fallback: this.boundsLoadFailedMessage() });
      },
    });
  }

  openEffortReportModal(): void {
    if (!this.projectId || !this.isAdminView()) return;

    this.effortReportError.set(null);
    this.effortReportUnbilledOnly = false;
    this.effortReportBoundsLoading.set(true);

    this.adminProjectsService.getUnbilledEffortBounds(this.projectId).subscribe({
      next: (bounds) => {
        if (bounds.from && bounds.to) {
          this.effortReportFormFrom = this.toDatetimeLocalValue(new Date(bounds.from));
          this.effortReportFormTo = this.toDatetimeLocalValue(new Date(bounds.to));
        } else {
          this.effortReportFormFrom = '';
          this.effortReportFormTo = '';
        }

        this.effortReportBoundsLoading.set(false);
        showBillingModal(this.effortReportModalOpen);
      },
      error: (error: unknown) => {
        this.effortReportBoundsLoading.set(false);
        this.notify.error(error, { fallback: this.boundsLoadFailedMessage() });
      },
    });
  }

  submitEffortReport(): void {
    if (!this.projectId || !this.isAdminView() || !this.isEffortReportFormValid() || this.effortReportSaving()) {
      return;
    }

    this.effortReportSaving.set(true);
    this.effortReportError.set(null);

    this.adminProjectsService
      .generateEffortReport(this.projectId, {
        from: this.datetimeLocalToIso(this.effortReportFormFrom),
        to: this.datetimeLocalToIso(this.effortReportFormTo),
        unbilledOnly: this.effortReportUnbilledOnly,
      })
      .pipe(finalize(() => this.effortReportSaving.set(false)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');

          anchor.href = url;
          anchor.download = `effort-report-${this.projectId}.pdf`;
          anchor.click();
          URL.revokeObjectURL(url);
          hideBillingModal(this.effortReportModalOpen);
        },
        error: () => {
          this.effortReportError.set(
            $localize`:@@featureProjectDetail-effortReportFailed:The effort report could not be generated.`,
          );
        },
      });
  }

  private boundsLoadFailedMessage(): string {
    return $localize`:@@featureProjectDetail-boundsLoadFailedToast:The unbilled effort of the project could not be loaded.`;
  }

  isEffortReportFormValid(): boolean {
    if (!this.effortReportFormFrom || !this.effortReportFormTo) return false;

    return new Date(this.effortReportFormTo).getTime() > new Date(this.effortReportFormFrom).getTime();
  }

  submitBillTime(): void {
    if (
      !this.projectId ||
      !this.isAdminView() ||
      !this.isBillTimeFormValid() ||
      !this.hasBillableSelection() ||
      !this.hasValidBillTimeCustomLineItems()
    ) {
      return;
    }

    const dto: BillProjectTimeDto = {
      from: this.datetimeLocalToIso(this.billFormFrom),
      to: this.datetimeLocalToIso(this.billFormTo),
      subscriptionId: this.billSubscriptionId.trim() || undefined,
      notifyCustomer: this.billDeliveryChoice() === 'email',
      includeTime: this.billIncludeTime,
    };

    if (this.billHasTravelPrice()) {
      dto.includeTravel = this.billIncludeTravel;
    }

    if (this.billPricingModel() === 'fixed' && this.billAmountNet != null && Number(this.billAmountNet) > 0) {
      dto.amountNet = Number(this.billAmountNet);
    }

    if (this.billCustomLineItems.length > 0) {
      dto.lineItems = this.billCustomLineItems.map((line) => ({
        description: line.description.trim(),
        quantity: requiredNumberInput(line.quantity),
        unitPriceNet: requiredNumberInput(line.unitPriceNet),
        taxCategory: line.taxCategory,
        ...inventoryPositionPayload(line),
      }));
    }

    const note = documentNoteToInput(this.billNote);

    if (note) {
      dto.note = note;
    }

    this.projectsFacade.billProjectTime(this.projectId, dto, this.billDeliveryChoice() === 'letter');
  }

  /** Something is selected to bill: time entries (when included) and / or trips (when included and charged). */
  hasBillableSelection(): boolean {
    const time = this.billIncludeTime ? this.billBoundsEntryCount() : 0;
    const travel = this.billHasTravelPrice() && this.billIncludeTravel ? this.billBoundsTripCount() : 0;

    return time + travel > 0;
  }

  billBoundsHint(): string {
    const entries = this.billBoundsEntryCount();

    if (!this.billHasTravelPrice()) {
      return $localize`:@@featureProjectDetail-billEffortBoundsTimeHint:Unbilled time entries: ${entries}:entries:.`;
    }

    return $localize`:@@featureProjectDetail-billEffortBoundsHint:Unbilled time entries: ${entries}:entries:. Unbilled trips: ${this.billBoundsTripCount()}:trips:.`;
  }

  /** Success message of the last bill effort run: invoice, billed time and the billed travel. */
  billResultMessage(result: BillProjectTimeResponse): string {
    const currency = result.currency ?? this.billCurrency();
    const parts: string[] = [];

    if (result.invoiceId) {
      const invoice = result.invoiceNumber ?? result.invoiceId;

      parts.push(
        $localize`:@@featureProjectDetail-billEffortSuccess:Effort billed on invoice ${invoice}:invoice:, ${this.formatMinutes(result.billedMinutes)}:time: of time, total ${formatBillingMoney(result.amountNet, currency)}:amount: net.`,
      );
    } else {
      parts.push(
        $localize`:@@featureProjectDetail-billEffortCovered:Effort covered by the maximum or fixed price, no invoice was created.`,
      );
    }

    if ((result.billedTripCount ?? 0) > 0) {
      parts.push(
        $localize`:@@featureProjectDetail-billEffortSuccessTravel:Travel: ${result.billedTripCount}:trips: trips, ${this.formatKm(result.travelKm ?? 0)}:distance:, ${this.formatMinutes(result.travelMinutes ?? 0)}:duration: driven, ${formatBillingMoney(result.travelAmountNet ?? 0, currency)}:amount: net.`,
      );
    }

    return parts.join(' ');
  }

  openTripsLogbook(): void {
    if (!this.projectId || !this.isAdminView()) return;

    void this.router.navigate(['/administration/vehicles/logbook'], { queryParams: { projectId: this.projectId } });
  }

  /** Records a business trip for this project, or opens one of its trips (full logbook entry) for editing. */
  openTripForm(row: ProjectTripResponse | null): void {
    if (!this.projectId || !this.isAdminView()) return;

    if (!row) {
      this.tripFormTrip.set(null);
      this.tripFormOpen.set(true);

      return;
    }

    this.adminVehiclesService.getTrip(row.id).subscribe({
      next: (trip) => {
        this.tripFormTrip.set(trip);
        this.tripFormOpen.set(true);
      },
      error: () => this.notify.error($localize`:@@featureProjectDetail-tripLoadFailed:Failed to load the trip.`),
    });
  }

  onTripRowAction(trip: ProjectTripResponse, action: string): void {
    if (action === 'edit') this.openTripForm(trip);
    else if (action === 'void') this.askVoidTrip(trip);
  }

  private askVoidTrip(trip: ProjectTripResponse): void {
    if (!this.isAdminView() || trip.billedAt) return;

    this.tripVoidTarget = trip;
    this.tripVoidError.set(null);
    this.tripVoidOpen.set(true);
  }

  /** Voids the trip in the logbook (it stays there with the reason) and leaves the project's travel. */
  voidTrip(reason: string): void {
    const target = this.tripVoidTarget;

    if (!target) return;

    this.tripVoiding.set(true);
    this.tripVoidError.set(null);
    this.adminVehiclesService
      .voidTrip(target.id, reason)
      .pipe(finalize(() => this.tripVoiding.set(false)))
      .subscribe({
        next: () => {
          this.tripVoidOpen.set(false);
          this.tripVoidTarget = null;
          this.notify.success($localize`:@@featureProjectDetail-tripVoidedToast:Trip voided.`);
          this.onTripSaved();
        },
        error: (error: unknown) => {
          const message = (error as { error?: { message?: string | string[] } })?.error?.message;

          this.tripVoidError.set(
            (Array.isArray(message) ? message.join(', ') : message) ??
              $localize`:@@featureProjectDetail-tripVoidFailed:The trip could not be voided.`,
          );
        },
      });
  }

  /** A trip was recorded or changed: the list and the travel figures of the summary follow. */
  onTripSaved(): void {
    if (!this.projectId) return;

    this.reloadTrips();
    this.projectsFacade.loadProjectSummary(this.projectId);
  }

  /** Reloads the current page of the trips. */
  reloadTrips(): void {
    if (!this.projectId) return;

    this.loadTrips(this.projectId, this.tripsPage(), this.tripsPageSize());
  }

  tripStart(trip: ProjectTripResponse): string {
    return trip.startedAt;
  }

  tripRoute(trip: ProjectTripResponse): string {
    const start = trip.startAddress?.trim();
    const end = trip.endAddress?.trim();

    if (!start || !end) return start || end || '-';

    return `${start} \u2192 ${end}`;
  }

  formatKm(km: number | null | undefined): string {
    const value = Number(km ?? 0);

    return `${new Intl.NumberFormat(billingLocale(), { maximumFractionDigits: 1 }).format(Number.isFinite(value) ? value : 0)} km`;
  }

  hasTravelPrice(project: ProjectResponse | null | undefined): boolean {
    return project?.travelPricePerKmNet != null || project?.travelPricePerHourNet != null;
  }

  /** The Travel summary card: the project charges travel or has trips. */
  private loadTrips(projectId: string, page: number, pageSize: number): void {
    const params = { limit: pageSize, offset: (page - 1) * pageSize };
    const request$: Observable<PaginatedProjectTripsResponse> = this.isAdminView()
      ? this.adminProjectsService.listTrips(projectId, params)
      : this.projectsService.listTrips(projectId, params);

    this.tripsRequest?.unsubscribe();
    this.tripsLoading.set(true);
    this.tripsError.set(null);
    this.tripsRequest = request$.pipe(finalize(() => this.tripsLoading.set(false))).subscribe({
      next: (response) => {
        this.trips.set(response.items);
        this.tripsTotal.set(response.total);
      },
      error: () => {
        this.trips.set([]);
        this.tripsTotal.set(0);
        this.tripsError.set($localize`:@@featureProjectDetail-tripsLoadFailed:Failed to load the trips.`);
      },
    });
  }

  /** The delivery of the billed invoice: the radio choice with a postal provider, else the email checkbox. */
  private billDeliveryChoice(): DeliveryChoice {
    if (this.postalAvailable()) return this.billDelivery;

    return this.billNotifyCustomer ? 'email' : 'none';
  }

  billTimeLineSummary(line: BillTimeFormLineItem): PricingTotalsSummary | null {
    const quantity = Number(line.quantity);
    const unitPriceNet = Number(line.unitPriceNet);

    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPriceNet) || unitPriceNet < 0) {
      return null;
    }

    const taxRate = rateForTaxCategory(this.taxRates(), line.taxCategory ?? 'standard');
    const totals = computeLineTotalsFromRate(quantity, unitPriceNet, taxRate);

    return buildPricingTotalsSummary({
      net: totals.net,
      tax: totals.tax,
      taxRate: totals.taxRate,
      gross: totals.gross,
    });
  }

  addBillTimeLineItem(): void {
    this.billCustomLineItems = [...this.billCustomLineItems, this.emptyBillTimeLineItem()];
  }

  lineTitle(lineIndex: number): string {
    return $localize`:@@featureAdminOffers-lineTitle:Line ${lineIndex + 1}:position:`;
  }

  onBillTimePositionTypeChange(line: BillTimeFormLineItem, positionType: InvoicePositionType): void {
    line.positionType = positionType;

    if (positionType === 'standard') {
      line.inventoryArticleId = null;
    }
  }

  /** Prefills price (when the article has a sales price), an empty description and VAT; clearing keeps input. */
  onBillTimeArticlePicked(line: BillTimeFormLineItem, article: InventoryArticle | null): void {
    applyInventoryArticlePrefill(line, article);
  }

  removeBillTimeLineItem(index: number): void {
    this.billCustomLineItems = this.billCustomLineItems.filter((_, itemIndex) => itemIndex !== index);
  }

  isBillTimeFormValid(): boolean {
    if (!this.billFormFrom || !this.billFormTo) return false;

    if (this.billAmountNet != null && !(Number(this.billAmountNet) > 0)) return false;

    return new Date(this.billFormTo).getTime() > new Date(this.billFormFrom).getTime();
  }

  hasValidBillTimeCustomLineItems(): boolean {
    return (
      this.billCustomLineItems.length === 0 ||
      this.billCustomLineItems.every(
        (item) =>
          item.description.trim().length > 0 &&
          item.quantity > 0 &&
          item.unitPriceNet >= 0 &&
          hasValidInventoryPosition(item),
      )
    );
  }

  openCreateTimeModal(): void {
    if (!this.isAdminView()) return;

    this.resetTimeForm();
    showBillingModal(this.createTimeModalOpen);
  }

  submitTimeEntry(): void {
    if (!this.projectId || !this.isAdminView() || !this.isTimeFormValid()) return;

    const employeeUserId = this.timeFormEmployeeUserId.trim();

    this.timeEntriesFacade.create(this.projectId, {
      startedAt: this.datetimeLocalToIso(this.timeFormStartedAt),
      endedAt: this.datetimeLocalToIso(this.timeFormEndedAt),
      description: this.timeFormDescription.trim() || undefined,
      // The recorder is the default employee: only another account is sent.
      ...(employeeUserId && employeeUserId !== this.signedInUser()?.id ? { employeeUserId } : {}),
    });
  }

  openEditTimeModal(entry: ProjectTimeEntryResponse): void {
    if (!this.isAdminView() || !this.isTimeEntryEditable(entry)) return;

    this.editTimeEntryId = entry.id;
    this.editTimeFormStartedAt = this.toDatetimeLocalValue(new Date(entry.startedAt));
    this.editTimeFormEndedAt = this.toDatetimeLocalValue(new Date(entry.endedAt));
    this.editTimeFormDescription = entry.description ?? '';
    this.editTimeFormEmployeeUserId = entry.employeeUserId ?? '';

    if (entry.employeeUserId) this.resolveUsers([entry.employeeUserId]);

    showBillingModal(this.editTimeModalOpen);
  }

  submitEditTimeEntry(): void {
    if (!this.projectId || !this.editTimeEntryId || !this.isEditTimeFormValid()) return;

    this.timeEntriesFacade.update(this.projectId, this.editTimeEntryId, {
      startedAt: this.datetimeLocalToIso(this.editTimeFormStartedAt),
      endedAt: this.datetimeLocalToIso(this.editTimeFormEndedAt),
      description: this.editTimeFormDescription.trim() || null,
      employeeUserId: this.editTimeFormEmployeeUserId.trim() || null,
    });
  }

  openDeleteTimeModal(entry: ProjectTimeEntryResponse): void {
    if (!this.isAdminView() || !this.isTimeEntryEditable(entry)) return;

    this.timeEntryToDelete = entry;
    showBillingModal(this.deleteTimeModalOpen);
  }

  submitDeleteTimeEntry(): void {
    if (!this.projectId || !this.timeEntryToDelete) return;

    this.timeEntriesFacade.remove(this.projectId, this.timeEntryToDelete.id);
  }

  onTimeRowAction(entry: ProjectTimeEntryResponse, action: string): void {
    if (action === 'edit') this.openEditTimeModal(entry);
    else if (action === 'delete') this.openDeleteTimeModal(entry);
    else if (action === 'copy-id') fpcCopyText(entry.id);
  }

  timeEntryStart(entry: ProjectTimeEntryResponse): string {
    return entry.startedAt;
  }

  /** Bulk Delete: one `DELETE …/time-entries/:id` per unbilled entry (same endpoint + authorization as the row). */
  async deleteSelectedTimeEntries(): Promise<void> {
    const projectId = this.projectId;
    const entries = this.deletableTimeSelection();

    if (!projectId || !this.isAdminView() || entries.length === 0) return;

    const result = await fpcRunBulk(entries, (entry) =>
      firstValueFrom(this.timeEntriesService.delete(projectId, entry.id)),
    );

    this.notify.result(dbBulkSummary(result, (entry) => this.timeEntryTitle(entry)));
    this.selectedTimeEntries.set([]);
    this.reloadTimeEntries();
  }

  /** Reloads the current page of the time entries (after a bulk action / billing; replace-page, no append). */
  reloadTimeEntries(): void {
    if (!this.projectId) return;

    this.timeEntriesFacade.load(this.projectId, this.timePage(), this.timePageSize(), this.timeSearch());
  }

  isTimeEntryEditable(entry: ProjectTimeEntryResponse): boolean {
    return !isProjectTimeEntryBilled(entry);
  }

  isTimeFormValid(): boolean {
    if (!this.timeFormStartedAt || !this.timeFormEndedAt) return false;

    return new Date(this.timeFormEndedAt).getTime() > new Date(this.timeFormStartedAt).getTime();
  }

  isEditTimeFormValid(): boolean {
    if (!this.editTimeFormStartedAt || !this.editTimeFormEndedAt) return false;

    return new Date(this.editTimeFormEndedAt).getTime() > new Date(this.editTimeFormStartedAt).getTime();
  }

  formatTimeEntryClockRange(startedAt: string, endedAt: string): string {
    return formatBillingClockRange(startedAt, endedAt);
  }

  timeEntryTitle(entry: ProjectTimeEntryResponse): string {
    const description = entry.description?.trim();

    return description || this.formatMinutes(entry.durationMinutes);
  }

  /** The hours belong to another account than the one that recorded them. */
  hasOtherEmployee(entry: ProjectTimeEntryResponse): boolean {
    return !!entry.employeeUserId && entry.employeeUserId !== entry.recordedByUserId;
  }

  /** Employee of the entry (email, else the id while it loads) when it differs from the recorder; else empty. */
  timeEntryEmployeeLabel(entry: ProjectTimeEntryResponse): string {
    if (!this.hasOtherEmployee(entry)) return '';

    const id = entry.employeeUserId as string;

    return this.knownUsers()[id]?.email ?? id;
  }

  /** Currency of the summary amounts: the billing currency, or the project currency without an exchange rate. */
  amountCurrency(
    summary: ProjectSummaryResponse | null | undefined,
    project: ProjectResponse | null | undefined,
  ): string | undefined {
    return summary?.amountCurrency ?? project?.currency ?? undefined;
  }

  /** Hint for a customer currency without an exchange rate (amounts then stay in the project currency). */
  billingCurrencyUnavailableMessage(
    summary: ProjectSummaryResponse,
    project: ProjectResponse | null | undefined,
  ): string {
    const missing = summary.billingCurrencyUnavailable ?? '';
    const shown = this.amountCurrency(summary, project) ?? '';

    return this.isAdminView()
      ? $localize`:@@featureProjectDetail-billingCurrencyUnavailableAdmin:No exchange rate into ${missing}:currency: exists yet. Amounts are shown in the project currency ${shown}:projectCurrency:, and the effort cannot be billed until a rate exists.`
      : $localize`:@@featureProjectDetail-billingCurrencyUnavailable:No exchange rate into ${missing}:currency: exists yet. Amounts are shown in the project currency ${shown}:projectCurrency:.`;
  }

  /** Loads the accounts not known yet (labels only; a failed lookup keeps the id). */
  private resolveUsers(ids: readonly string[]): void {
    for (const id of new Set(ids)) {
      if (!id || this.knownUsers()[id] || this.requestedUserIds.has(id)) continue;

      this.requestedUserIds.add(id);
      this.authService
        .getUser(id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (user) => this.rememberUser(user),
          error: () => undefined,
        });
    }
  }

  private rememberUser(user: UserResponseDto): void {
    this.knownUsers.update((users) => ({ ...users, [user.id]: user }));
  }

  formatMinutes(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;

    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  hasUnbilledTime(summary: ProjectSummaryResponse | null | undefined): boolean {
    return !!summary && summary.unbilledMinutes > 0;
  }

  /** Unbilled time or unbilled trips (trips are reported only when the project charges travel). */
  hasUnbilledEffort(summary: ProjectSummaryResponse | null | undefined): boolean {
    return this.hasUnbilledTime(summary) || (summary?.unbilledTripCount ?? 0) > 0;
  }

  hasTargetHours(targetHours: number | null | undefined): boolean {
    return hasProjectTargetHours(targetHours);
  }

  formatTargetHoursDuration(targetHours: number | null | undefined): string {
    return hasProjectTargetHours(targetHours) ? formatProjectTargetHoursDuration(targetHours) : '';
  }

  trackedTimeTargetAriaLabel(trackedMinutes: number, targetHours: number | null | undefined): string {
    return `${this.formatMinutes(trackedMinutes)} / ${this.formatTargetHoursDuration(targetHours)}`;
  }

  targetHoursProgress(trackedMinutes: number, targetHours: number | null | undefined): ProjectSummaryProgressBar {
    return computeProjectTargetHoursProgress(trackedMinutes, targetHours);
  }

  ticketsDoneProgress(summary: ProjectSummaryResponse): ProjectSummaryProgressBar {
    if (this.isAdminView()) {
      return computeProjectOpenDoneProgress(summary.openTicketCount, summary.doneTicketCount);
    }

    return computeProjectTicketsDoneProgress(summary.openTicketCount, summary.doneTicketCount);
  }

  milestonesCompleteProgress(summary: ProjectSummaryResponse): ProjectSummaryProgressBar {
    if (this.isAdminView()) {
      return computeProjectOpenDoneProgress(summary.openMilestoneCount, this.completedMilestoneCount(summary));
    }

    return computeProjectMilestonesCompleteProgress(summary.openMilestoneCount, summary.milestoneCount);
  }

  hasOpenDoneSplit(progress: ProjectSummaryProgressBar): boolean {
    return progress.openPct != null;
  }

  /** Whether the open/done bar renders a leading "open" segment. */
  hasOpenSegment(progress: ProjectSummaryProgressBar): boolean {
    return this.hasOpenDoneSplit(progress) && progress.openPct! > 0;
  }

  /** Stacked segments for open/done bars: optional open share first, then the done share. */
  openDoneProgressSegments(progress: ProjectSummaryProgressBar): FpcProgressSegment[] {
    const done: FpcProgressSegment = { value: progress.primaryPct };

    return this.hasOpenSegment(progress) ? [{ value: progress.openPct!, variant: 'secondary' }, done] : [done];
  }

  /** Stacked segments for the tracked-time bar: target share first, then the overrun share when over target. */
  targetHoursProgressSegments(progress: ProjectSummaryProgressBar): FpcProgressSegment[] {
    const within: FpcProgressSegment = { value: progress.primaryPct };

    return progress.isOver ? [within, { value: progress.dangerPct }] : [within];
  }

  totalTicketCount(summary: ProjectSummaryResponse): number {
    return summary.openTicketCount + summary.doneTicketCount;
  }

  completedMilestoneCount(summary: ProjectSummaryResponse): number {
    return summary.milestoneCount - summary.openMilestoneCount;
  }

  milestoneSummaryPrimaryCount(summary: ProjectSummaryResponse): number {
    return this.isAdminView() ? summary.openMilestoneCount : this.completedMilestoneCount(summary);
  }

  ticketSummaryPrimaryCount(summary: ProjectSummaryResponse): number {
    return this.isAdminView() ? summary.openTicketCount : summary.doneTicketCount;
  }

  private resetTimeForm(): void {
    const { startedAt, endedAt } = this.defaultTimeRangeLocal();

    this.timeFormStartedAt = startedAt;
    this.timeFormEndedAt = endedAt;
    this.timeFormDescription = '';

    const signedIn = this.signedInUser();

    this.timeFormEmployeeUserId = signedIn?.id ?? '';

    if (signedIn && !this.knownUsers()[signedIn.id]) {
      this.rememberUser({
        id: signedIn.id,
        email: signedIn.email,
        role: signedIn.role as UserResponseDto['role'],
        createdAt: '',
        updatedAt: '',
      });
    }
  }

  private defaultTimeRangeLocal(): { startedAt: string; endedAt: string } {
    const end = new Date();

    end.setSeconds(0, 0);

    const start = new Date(end.getTime() - 60 * 60 * 1000);

    return {
      startedAt: this.toDatetimeLocalValue(start),
      endedAt: this.toDatetimeLocalValue(end),
    };
  }

  private toDatetimeLocalValue(date: Date): string {
    const pad = (value: number): string => value.toString().padStart(2, '0');

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  private datetimeLocalToIso(localValue: string): string {
    return new Date(localValue).toISOString();
  }

  private registerTimeEntryModalCloseWatchers(): void {
    // Registered before the close watchers (which close the dialog): the open dialog names the outcome. The time
    // dialogs show no inline error, so failures become error toasts while the dialog stays open; mutations of the
    // embedded board (same store slice) are left to the board.
    watchMutationFeedback({
      loading$: this.timeSaving$,
      error$: this.timeMutationError$,
      notify: this.notify,
      destroyRef: this.destroyRef,
      inline: () => !this.timeModalOpen(),
      success: () =>
        this.createTimeModalOpen()
          ? $localize`:@@featureProjectDetail-timeEntryCreatedToast:Time entry added.`
          : this.editTimeModalOpen()
            ? $localize`:@@featureProjectDetail-timeEntrySavedToast:Time entry saved.`
            : this.deleteTimeModalOpen()
              ? $localize`:@@featureProjectDetail-timeEntryDeletedToast:Time entry deleted.`
              : null,
    });
    watchBillingMutationModalClose({
      loading$: this.timeSaving$,
      error$: this.timeMutationError$,
      open: this.createTimeModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => this.resetTimeForm(),
    });
    watchBillingMutationModalClose({
      loading$: this.timeSaving$,
      error$: this.timeMutationError$,
      open: this.editTimeModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.editTimeEntryId = '';
      },
    });
    watchBillingMutationModalClose({
      loading$: this.timeSaving$,
      error$: this.timeMutationError$,
      open: this.deleteTimeModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.timeEntryToDelete = null;
      },
    });
  }

  private timeModalOpen(): boolean {
    return this.createTimeModalOpen() || this.editTimeModalOpen() || this.deleteTimeModalOpen();
  }

  private registerBillTimeModalCloseWatcher(): void {
    // Failures stay inline in the bill dialog; the result of a successful run becomes a success toast.
    watchBillingMutationModalClose({
      loading$: this.billing$,
      error$: this.billError$,
      open: this.billTimeModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.lastBillResult$.pipe(take(1)).subscribe((result) => {
          if (result) this.notify.success(this.billResultMessage(result));
        });
        this.resetBillTimeCustomFields();

        if (this.projectId && this.activeTab() === 'time') {
          this.reloadTimeEntries();
        }

        if (this.projectId && this.activeTab() === 'travel') {
          this.reloadTrips();
        }
      },
    });
  }

  priceLimitSummaryLabel(model: ProjectPricingModel): string {
    return model === 'fixed'
      ? $localize`:@@featureProjectDetail-remainingFixedPrice:Remaining of fixed price`
      : $localize`:@@featureProjectDetail-remainingMaxPrice:Remaining of maximum price`;
  }

  billFixedAmountHint(): string {
    return $localize`:@@featureProjectDetail-billEffortAmountHint:Leave empty to bill the remaining fixed price (${this.formatRemainingPrice()}:amount:). Enter an amount to bill an instalment. Travel is billed on top.`;
  }

  billCappedHint(): string {
    return $localize`:@@featureProjectDetail-billEffortCappedHint:Time is billed at the hourly rate up to the remaining maximum price (${this.formatRemainingPrice()}:amount:). Once it is used up, entries are marked as covered without an invoice. Travel is billed on top.`;
  }

  private formatRemainingPrice(): string {
    return formatBillingMoney(this.billRemainingPriceNet() ?? 0, this.billCurrency());
  }

  private resetBillTimeCustomFields(): void {
    this.billAmountNet = null;
    this.billSubscriptionId = '';
    this.billCustomLineItems = [];
    this.billNote = '';
    this.billNotifyCustomer = true;
    this.billDelivery = 'email';
    this.billIncludeTime = true;
    this.billIncludeTravel = true;
    this.billTimeSubscriptions.set([]);
    this.billTimeSubscriptionsLoading.set(false);
    this.billTimeSubscriptionsRequest?.unsubscribe();
    this.billTimeSubscriptionsRequest = undefined;
  }

  private emptyBillTimeLineItem(): BillTimeFormLineItem {
    return {
      description: '',
      quantity: 1,
      unitPriceNet: 0,
      taxCategory: 'standard',
      positionType: 'standard',
      inventoryArticleId: null,
    };
  }

  private loadBillTimeSubscriptions(userId: string): void {
    this.billTimeSubscriptionsRequest?.unsubscribe();
    this.billTimeSubscriptionsLoading.set(true);
    this.billTimeSubscriptionsRequest = this.adminBillingService
      .listUserSubscriptions(userId, { limit: 100 })
      .pipe(finalize(() => this.billTimeSubscriptionsLoading.set(false)))
      .subscribe({
        next: (subscriptions) => this.billTimeSubscriptions.set(subscriptions),
        error: () => this.billTimeSubscriptions.set([]),
      });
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

  private readProjectContext(): {
    projectId: string;
    viewMode: ProjectViewMode;
    tab: ProjectDetailTab;
    rawTab: string | null;
  } {
    let projectId = '';
    let viewMode: ProjectViewMode = 'customer';
    let rawTab: string | null = null;

    for (const route of this.route.pathFromRoot) {
      const routeProjectId = route.snapshot.paramMap.get('projectId');

      if (routeProjectId) {
        projectId = routeProjectId;
      }

      const routeTab = route.snapshot.paramMap.get('tab');

      if (routeTab) {
        rawTab = routeTab;
      }

      const routeViewMode = route.snapshot.data['projectViewMode'];

      if (routeViewMode === 'admin' || routeViewMode === 'customer') {
        viewMode = routeViewMode;
      }
    }

    if (viewMode === 'customer' && this.router.url.includes('/administration/projects/')) {
      viewMode = 'admin';
    }

    const tab = parseProjectDetailTab(rawTab, viewMode === 'admin');

    return { projectId, viewMode, tab, rawTab };
  }

  private projectTabLink(projectId: string, viewMode: ProjectViewMode, tab: ProjectDetailTab): string[] {
    const prefix = viewMode === 'admin' ? '/administration/projects' : '/projects';

    return [prefix, projectId, tab];
  }
}
