import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Input,
  LOCALE_ID,
  OnChanges,
  OnInit,
  SimpleChanges,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListHeaderComponent,
  FpcListItemComponent,
  FpcListSearchComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
  FpcTableCellDirective,
  FpcTruncateTitleDirective,
  type FpcTableState,
  type FpcKeyValueItem,
  type FpcTableColumn,
  fpcFormatDateTime,
} from '@forepath/shared/frontend/ui-components';

import { highlightLogLine } from '../../../shared/log-output/log-highlight';
import { toastContributorFeedback } from '../../contributor-feedback';
import { UpdateManagerFacade } from '../state/update-manager.facade';
import type {
  UpdateManagerAutomaticMode,
  UpdateManagerHistoryEntry,
  UpdateManagerManager,
  UpdateManagerPackageManager,
  UpdateManagerPendingUpdate,
  UpdateManagerRun,
  UpdateManagerRunAction,
  UpdateManagerRunStatus,
  UpdateManagerSelection,
  UpdateManagerTaskRequest,
  UpdateManagerUnsupportedManager,
} from '../update-manager.types';

import {
  buildRowGroups,
  isSameSelection,
  managerTone,
  packageNamesValid,
  parsePackageNames,
  runTone,
  sortRuns,
  type UpdateManagerRow,
} from './update-manager-tab.utils';

/** Pixels from bottom still treated as "pinned" for auto-scroll of the task output. */
const LOGS_STICK_BOTTOM_THRESHOLD_PX = 32;

/** Action waiting for confirmation (upgrades, holds, reboot, tooling removal). */
interface PendingConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  run: () => void;
}

@Component({
  selector: 'framework-update-manager-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListHeaderComponent,
    FpcListItemComponent,
    FpcListSearchComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
    FpcTableCellDirective,
    FpcTruncateTitleDirective,
  ],
  templateUrl: './update-manager-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './update-manager-tab.component.scss',
})
export class UpdateManagerTabComponent implements OnInit, OnChanges {
  @Input({ required: true }) subscriptionId!: string;
  @Input({ required: true }) itemId!: string;
  @Input() adminMode = false;

  private readonly facade = inject(UpdateManagerFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly logsViewport = viewChild<ElementRef<HTMLPreElement>>('logsViewport');

  private enteredKey = '';
  private stickLogsToBottom = true;
  private lastPinnedRunId: string | null = null;

  /** Mobile drawer; closed by default. Desktop always shows the list via CSS. */
  readonly sidebarOpen = signal(false);
  readonly searchQuery = signal('');
  readonly confirmation = signal<PendingConfirmation | null>(null);
  readonly confirmOpen = signal(false);
  /** Selected rows of the pending updates table. */
  readonly selectedUpdates = signal<readonly string[]>([]);

  readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  readonly runs = toSignal(this.facade.runs$, { initialValue: [] as UpdateManagerRun[] });
  readonly history = toSignal(this.facade.history$, { initialValue: null as UpdateManagerHistoryEntry[] | null });
  readonly historyError = toSignal(this.facade.historyError$, { initialValue: null as string | null });
  readonly selected = toSignal(this.facade.selected$, { initialValue: null as UpdateManagerSelection | null });
  readonly runDetail = toSignal(this.facade.runDetail$, { initialValue: null });
  readonly activeRun = toSignal(this.facade.activeRun$, { initialValue: null as UpdateManagerRun | null });
  readonly loadingOverview = toSignal(this.facade.loadingOverview$, { initialValue: false });
  readonly loadingHistory = toSignal(this.facade.loadingHistory$, { initialValue: false });
  readonly loadingRunDetail = toSignal(this.facade.loadingRunDetail$, { initialValue: false });
  readonly pendingAction = toSignal(this.facade.pendingAction$, { initialValue: null as string | null });
  readonly runDetailError = toSignal(this.facade.runDetailError$, { initialValue: null as string | null });
  readonly rebootScheduledAt = toSignal(this.facade.rebootScheduledAt$, { initialValue: null as string | null });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });

  // Package dialog (install or remove).
  readonly packageModalOpen = signal(false);
  readonly packageModalMode = signal<'install' | 'remove'>('install');
  packageModalManager: UpdateManagerPackageManager = 'apt';
  packageModalText = '';
  // Automatic updates panel.
  automaticMode: UpdateManagerAutomaticMode = 'security';
  private automaticModeLoadedFrom: UpdateManagerAutomaticMode | null | undefined = undefined;

  readonly managerLabels: Record<UpdateManagerPackageManager | UpdateManagerUnsupportedManager, string> = {
    apt: $localize`:@@featureUpdateManager-managerApt:APT (Debian packages)`,
    dnf: $localize`:@@featureUpdateManager-managerDnf:DNF (RPM packages)`,
    snap: $localize`:@@featureUpdateManager-managerSnap:Snap`,
    flatpak: $localize`:@@featureUpdateManager-managerFlatpak:Flatpak`,
    brew: $localize`:@@featureUpdateManager-managerBrew:Homebrew`,
    zypper: $localize`:@@featureUpdateManager-managerZypper:Zypper`,
    pacman: $localize`:@@featureUpdateManager-managerPacman:Pacman`,
    apk: $localize`:@@featureUpdateManager-managerApk:APK`,
  };
  readonly actionLabels: Record<UpdateManagerRunAction, string> = {
    refresh: $localize`:@@featureUpdateManager-actionRefresh:Refresh package lists`,
    upgrade: $localize`:@@featureUpdateManager-actionUpgrade:Upgrade`,
    install: $localize`:@@featureUpdateManager-actionInstall:Install packages`,
    remove: $localize`:@@featureUpdateManager-actionRemove:Remove packages`,
    hold: $localize`:@@featureUpdateManager-actionHold:Hold packages`,
    unhold: $localize`:@@featureUpdateManager-actionUnhold:Release packages`,
    'automatic-updates': $localize`:@@featureUpdateManager-actionAutomatic:Automatic updates`,
    reboot: $localize`:@@featureUpdateManager-actionReboot:Reboot`,
    'install-tooling': $localize`:@@featureUpdateManager-actionInstallTooling:Install tooling`,
    'uninstall-tooling': $localize`:@@featureUpdateManager-actionUninstallTooling:Remove tooling`,
  };
  readonly statusLabels: Record<UpdateManagerRunStatus, string> = {
    running: $localize`:@@featureUpdateManager-statusRunning:Running`,
    completed: $localize`:@@featureUpdateManager-statusCompleted:Completed`,
    failed: $localize`:@@featureUpdateManager-statusFailed:Failed`,
  };
  readonly scopeLabels: Record<string, string> = {
    all: $localize`:@@featureUpdateManager-scopeAll:all updates`,
    security: $localize`:@@featureUpdateManager-scopeSecurity:security updates`,
    packages: $localize`:@@featureUpdateManager-scopePackages:selected packages`,
  };
  readonly automaticLabels: Record<UpdateManagerAutomaticMode, string> = {
    off: $localize`:@@featureUpdateManager-automaticOff:Off`,
    security: $localize`:@@featureUpdateManager-automaticSecurity:Security updates`,
    all: $localize`:@@featureUpdateManager-automaticAll:All updates`,
  };
  readonly automaticModes: UpdateManagerAutomaticMode[] = ['off', 'security', 'all'];
  readonly initiatorLabels: Record<UpdateManagerRun['initiator'], string> = {
    customer: $localize`:@@featureUpdateManager-initiatorCustomer:Customer`,
    admin: $localize`:@@featureUpdateManager-initiatorAdmin:Administrator`,
    system: $localize`:@@featureUpdateManager-initiatorSystem:Decabill`,
  };

  readonly searchPlaceholder = $localize`:@@featureUpdateManager-search:Search`;
  readonly refreshLabel = $localize`:@@featureUpdateManager-refresh:Refresh`;
  readonly checkLabel = $localize`:@@featureUpdateManager-checkUpdates:Check for updates`;
  readonly installPackagesLabel = $localize`:@@featureUpdateManager-installPackages:Install packages`;
  readonly removePackagesLabel = $localize`:@@featureUpdateManager-removePackages:Remove packages`;
  readonly upgradeAllLabel = $localize`:@@featureUpdateManager-upgradeAll:Upgrade all`;
  readonly upgradeSecurityLabel = $localize`:@@featureUpdateManager-upgradeSecurity:Security updates only`;
  readonly upgradeSelectedLabel = $localize`:@@featureUpdateManager-upgradeSelected:Upgrade selected`;
  readonly holdSelectedLabel = $localize`:@@featureUpdateManager-holdSelected:Hold selected`;
  readonly releaseLabel = $localize`:@@featureUpdateManager-release:Release`;
  readonly rebootLabel = $localize`:@@featureUpdateManager-reboot:Reboot server`;
  readonly installToolingLabel = $localize`:@@featureUpdateManager-installTooling:Install tooling`;
  readonly managerActionsLabel = $localize`:@@featureUpdateManager-managerActionsAria:Package manager actions`;
  readonly updatesActionsLabel = $localize`:@@featureUpdateManager-updatesActionsAria:Update actions`;
  readonly systemActionsLabel = $localize`:@@featureUpdateManager-systemActionsAria:Server actions`;
  readonly pendingUpdatesLabel = $localize`:@@featureUpdateManager-pendingUpdates:Pending updates`;
  readonly historyLabel = $localize`:@@featureUpdateManager-history:Recent package transactions`;
  readonly securityBadge = $localize`:@@featureUpdateManager-securityBadge:Security`;
  readonly heldBadge = $localize`:@@featureUpdateManager-heldBadge:Held`;
  readonly noUpdatesText = $localize`:@@featureUpdateManager-noUpdates:No pending updates.`;
  readonly noHistoryText = $localize`:@@featureUpdateManager-noHistory:No package transactions recorded.`;

  readonly updateColumns: FpcTableColumn<UpdateManagerPendingUpdate>[] = [
    {
      id: 'name',
      label: $localize`:@@featureUpdateManager-colPackage:Package`,
      value: (row) => row.name,
      required: true,
      mono: true,
    },
    {
      id: 'currentVersion',
      label: $localize`:@@featureUpdateManager-colCurrent:Installed`,
      value: (row) => row.currentVersion ?? '',
      mono: true,
    },
    {
      id: 'newVersion',
      label: $localize`:@@featureUpdateManager-colNew:Available`,
      value: (row) => row.newVersion ?? '',
      mono: true,
    },
    { id: 'source', label: $localize`:@@featureUpdateManager-colSource:Source`, value: (row) => row.source ?? '' },
    {
      id: 'flags',
      label: $localize`:@@featureUpdateManager-colFlags:Notes`,
      value: (row) => (row.security ? 2 : 0) + (row.held ? 1 : 0),
      align: 'end',
    },
  ];
  readonly historyColumns: FpcTableColumn<UpdateManagerHistoryEntry>[] = [
    {
      id: 'startedAt',
      label: $localize`:@@featureUpdateManager-colDate:Date`,
      value: (row) => (row.startedAt ? this.formatDateTime(row.startedAt) : ''),
      required: true,
    },
    {
      id: 'command',
      label: $localize`:@@featureUpdateManager-colCommand:Command`,
      value: (row) => row.command ?? row.actions ?? '',
      mono: true,
    },
    {
      id: 'changes',
      label: $localize`:@@featureUpdateManager-colChanges:Changes`,
      value: (row) => this.historyChanges(row),
    },
  ];
  readonly updateRowId = (row: UpdateManagerPendingUpdate) => row.name;
  readonly historyRowId = (row: UpdateManagerHistoryEntry) => row.id;

  readonly managers = computed(() => this.overview()?.managers ?? []);
  readonly sortedRuns = computed(() => sortRuns(this.runs()));

  readonly groups = computed(() => {
    const overview = this.overview();
    const managerRows: UpdateManagerRow[] = [
      ...(overview?.managers ?? []).map((manager) => this.managerRow(manager)),
      ...(overview?.unsupportedManagers ?? []).map((manager) => this.unsupportedRow(manager)),
    ];
    const runRows = this.sortedRuns().map((run) => this.runRow(run));

    return buildRowGroups(
      [
        {
          type: 'managers',
          title: $localize`:@@featureUpdateManager-groupManagers:Package managers`,
          rows: managerRows,
        },
        { type: 'runs', title: $localize`:@@featureUpdateManager-groupRuns:Update tasks`, rows: runRows },
      ],
      this.searchQuery(),
    );
  });

  readonly selectedManager = computed(() => {
    const selected = this.selected();

    return selected?.type === 'manager'
      ? (this.managers().find((manager) => manager.manager === selected.id) ?? null)
      : null;
  });
  readonly selectedUnsupported = computed(() => {
    const selected = this.selected();

    return selected?.type === 'unsupported' && this.overview()?.unsupportedManagers.includes(selected.id)
      ? selected.id
      : null;
  });
  readonly selectedRun = computed(() => {
    const selected = this.selected();

    if (selected?.type !== 'run') return null;

    const detail = this.runDetail();

    return detail?.id === selected.id ? detail : (this.runs().find((run) => run.id === selected.id) ?? null);
  });
  readonly selectedRunLog = computed(() => {
    const run = this.selectedRun();

    return run && 'logTail' in run ? (run.logTail as string) : '';
  });
  readonly highlightedLogLines = computed(() =>
    this.selectedRunLog()
      .replace(/\r/g, '')
      .split('\n')
      .filter((line, index, all) => !(index === all.length - 1 && line === ''))
      .map((line) => highlightLogLine(line)),
  );

  readonly showMain = computed(
    () => this.selectedManager() != null || this.selectedUnsupported() != null || this.selectedRun() != null,
  );
  readonly isSystemManager = computed(() => {
    const manager = this.selectedManager();

    return !!manager && manager.manager === this.overview()?.systemManager;
  });
  /** Managers that can install or remove (dialog choices). */
  readonly packageModalManagers = computed(() =>
    this.managers().filter((manager) =>
      this.packageModalMode() === 'install' ? manager.capabilities.install : manager.capabilities.remove,
    ),
  );
  readonly packageModalNames = signal<string[]>([]);
  readonly taskRunning = computed(() => this.activeRun() != null);

  constructor() {
    this.destroyRef.onDestroy(() => this.facade.clear());
    // A task or reboot that could not be started becomes an error toast.
    toastContributorFeedback({
      notify: this.notify,
      destroyRef: this.destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.dismissActionError(),
    });

    // The table selection belongs to one package manager.
    effect(() => {
      this.selectedManager()?.manager;
      this.selectedUpdates.set([]);
    });

    // The automatic-updates select follows the host until the user changes it.
    effect(() => {
      const mode = this.overview()?.automaticUpdates;

      if (mode !== this.automaticModeLoadedFrom) {
        this.automaticModeLoadedFrom = mode;
        this.automaticMode = mode ?? 'security';
      }
    });

    afterRenderEffect(() => {
      const runId = this.selectedRun()?.id ?? null;
      const text = this.selectedRunLog();
      const viewport = this.logsViewport()?.nativeElement;

      if (runId !== this.lastPinnedRunId) {
        this.lastPinnedRunId = runId;
        this.stickLogsToBottom = true;
      }

      if (!this.stickLogsToBottom || !viewport || text.length === 0) {
        return;
      }

      viewport.scrollTop = viewport.scrollHeight;
    });
  }

  ngOnInit(): void {
    this.enterIfReady();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['subscriptionId'] && !changes['itemId'] && !changes['adminMode']) {
      return;
    }

    this.enterIfReady();
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((open) => !open);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  refresh(): void {
    this.facade.refresh();
  }

  open(ref: UpdateManagerSelection): void {
    this.facade.select(ref);
    this.closeSidebar();
  }

  back(): void {
    this.facade.select(null);
  }

  isActive(ref: UpdateManagerSelection): boolean {
    return isSameSelection(this.selected(), ref);
  }

  isPending(key: string): boolean {
    return this.pendingAction() === key;
  }

  checkForUpdates(manager?: UpdateManagerPackageManager): void {
    this.start(`refresh:${manager ?? 'all'}`, { kind: 'refresh', ...(manager ? { manager } : {}) });
  }

  upgradeAll(manager: UpdateManagerManager): void {
    this.ask({
      title: this.upgradeAllLabel,
      message: $localize`:@@featureUpdateManager-confirmUpgradeAll:Installs all ${manager.pendingCount}:count: pending ${this.managerLabels[manager.manager]}:manager: updates. Services may restart during the upgrade.`,
      confirmLabel: this.upgradeAllLabel,
      danger: false,
      run: () =>
        this.start(`upgrade:${manager.manager}:all`, { kind: 'upgrade', manager: manager.manager, scope: 'all' }),
    });
  }

  upgradeSecurity(manager: UpdateManagerManager): void {
    this.ask({
      title: this.upgradeSecurityLabel,
      message: $localize`:@@featureUpdateManager-confirmUpgradeSecurity:Installs the ${manager.securityCount}:count: pending security updates. Services may restart during the upgrade.`,
      confirmLabel: this.upgradeSecurityLabel,
      danger: false,
      run: () =>
        this.start(`upgrade:${manager.manager}:security`, {
          kind: 'upgrade',
          manager: manager.manager,
          scope: 'security',
        }),
    });
  }

  upgradeSelected(manager: UpdateManagerManager): void {
    const packages = [...this.selectedUpdates()];

    if (packages.length === 0) return;

    this.ask({
      title: this.upgradeSelectedLabel,
      message: $localize`:@@featureUpdateManager-confirmUpgradeSelected:Upgrades ${packages.length}:count: selected packages: ${this.listPreview(packages)}:packages:.`,
      confirmLabel: this.upgradeSelectedLabel,
      danger: false,
      run: () =>
        this.start(`upgrade:${manager.manager}:packages`, {
          kind: 'upgrade',
          manager: manager.manager,
          scope: 'packages',
          packages,
        }),
    });
  }

  holdSelected(manager: UpdateManagerManager): void {
    const packages = [...this.selectedUpdates()];

    if (packages.length === 0) return;

    this.ask({
      title: this.holdSelectedLabel,
      message: $localize`:@@featureUpdateManager-confirmHold:Held packages get no updates (also no security updates) until they are released: ${this.listPreview(packages)}:packages:.`,
      confirmLabel: this.holdSelectedLabel,
      danger: false,
      run: () =>
        this.start(`hold:${manager.manager}`, { kind: 'hold', manager: manager.manager, packages, hold: true }),
    });
  }

  release(manager: UpdateManagerManager, name: string): void {
    this.start(`unhold:${manager.manager}:${name}`, {
      kind: 'hold',
      manager: manager.manager,
      packages: [name],
      hold: false,
    });
  }

  saveAutomaticUpdates(): void {
    const mode = this.automaticMode;

    this.start('automatic-updates', { kind: 'automatic-updates', mode });
  }

  installTooling(): void {
    this.start('install-tooling', { kind: 'install-tooling' });
  }

  rebootServer(): void {
    this.ask({
      title: this.rebootLabel,
      message: $localize`:@@featureUpdateManager-confirmReboot:The server restarts in 15 seconds and is unavailable for a short time.`,
      confirmLabel: this.rebootLabel,
      danger: true,
      run: () => this.facade.reboot(),
    });
  }

  openPackageModal(mode: 'install' | 'remove', manager?: UpdateManagerPackageManager): void {
    this.packageModalMode.set(mode);

    const choices = this.packageModalManagers();

    this.packageModalManager =
      manager && choices.some((entry) => entry.manager === manager)
        ? manager
        : (choices[0]?.manager ?? this.overview()?.systemManager ?? 'apt');
    this.packageModalText = '';
    this.packageModalNames.set([]);
    this.packageModalOpen.set(true);
  }

  onPackageTextChange(text: string): void {
    this.packageModalText = text;
    this.packageModalNames.set(parsePackageNames(text));
  }

  packageModalValid(): boolean {
    return packageNamesValid(this.packageModalNames());
  }

  submitPackageModal(): void {
    const packages = this.packageModalNames();

    if (!packageNamesValid(packages)) return;

    const mode = this.packageModalMode();

    this.packageModalOpen.set(false);
    this.start(`${mode}:${this.packageModalManager}`, { kind: mode, manager: this.packageModalManager, packages });
  }

  confirm(): void {
    const pending = this.confirmation();

    this.confirmOpen.set(false);
    this.confirmation.set(null);
    pending?.run();
  }

  cancelConfirmation(): void {
    this.confirmOpen.set(false);
    this.confirmation.set(null);
  }

  onLogsScroll(event: Event): void {
    const target = event.target;

    if (!(target instanceof HTMLElement)) {
      return;
    }

    this.stickLogsToBottom =
      target.scrollHeight - target.scrollTop - target.clientHeight <= LOGS_STICK_BOTTOM_THRESHOLD_PX;
  }

  managerFacts(manager: UpdateManagerManager): FpcKeyValueItem[] {
    const overview = this.overview();
    const facts: FpcKeyValueItem[] = [
      {
        key: 'pending',
        label: $localize`:@@featureUpdateManager-factPending:Pending updates`,
        value: String(manager.pendingCount),
      },
    ];

    if (manager.capabilities.securityUpgrade) {
      facts.push({
        key: 'security',
        label: $localize`:@@featureUpdateManager-factSecurity:Security updates`,
        value: String(manager.securityCount),
      });
    }

    if (manager.capabilities.hold) {
      facts.push({
        key: 'held',
        label: $localize`:@@featureUpdateManager-factHeld:Held packages`,
        value: String(manager.held.length),
      });
    }

    if (manager.owner) {
      facts.push({
        key: 'owner',
        label: $localize`:@@featureUpdateManager-factOwner:Runs as`,
        value: manager.owner,
        mono: true,
      });
    }

    if (this.isSystemManager() && overview) {
      facts.push(
        {
          key: 'os',
          label: $localize`:@@featureUpdateManager-factOs:Operating system`,
          value: overview.os.prettyName ?? overview.os.id ?? null,
        },
        {
          key: 'reboot',
          label: $localize`:@@featureUpdateManager-factReboot:Reboot`,
          value: overview.reboot.required
            ? $localize`:@@featureUpdateManager-rebootRequired:Required`
            : $localize`:@@featureUpdateManager-rebootNotRequired:Not required`,
        },
        {
          key: 'tooling',
          label: $localize`:@@featureUpdateManager-factTooling:Update tooling`,
          value: overview.tooling.installed
            ? $localize`:@@featureUpdateManager-toolingInstalled:Installed`
            : $localize`:@@featureUpdateManager-toolingMissing:Not installed`,
        },
      );
    }

    facts.push({
      key: 'checked',
      label: $localize`:@@featureUpdateManager-factChecked:Checked`,
      value: overview ? this.formatDateTime(overview.collectedAt) : null,
    });

    return facts;
  }

  runFacts(run: UpdateManagerRun): FpcKeyValueItem[] {
    return [
      { key: 'status', label: $localize`:@@featureUpdateManager-factStatus:Status` },
      {
        key: 'manager',
        label: $localize`:@@featureUpdateManager-factManager:Package manager`,
        value: run.manager ? this.managerLabels[run.manager] : null,
      },
      {
        key: 'packages',
        label: $localize`:@@featureUpdateManager-factPackages:Packages`,
        value: run.packages.length > 0 ? run.packages.join(', ') : null,
        mono: run.packages.length > 0,
      },
      {
        key: 'option',
        label: $localize`:@@featureUpdateManager-factOption:Option`,
        value: run.option
          ? (this.scopeLabels[run.option] ??
            this.automaticLabels[run.option as UpdateManagerAutomaticMode] ??
            run.option)
          : null,
      },
      {
        key: 'initiator',
        label: $localize`:@@featureUpdateManager-factInitiator:Started by`,
        value: this.initiatorLabels[run.initiator],
      },
      {
        key: 'started',
        label: $localize`:@@featureUpdateManager-factStarted:Started`,
        value: this.formatDateTime(run.startedAt),
      },
      {
        key: 'finished',
        label: $localize`:@@featureUpdateManager-factFinished:Finished`,
        value: run.finishedAt ? this.formatDateTime(run.finishedAt) : null,
      },
      {
        key: 'exit',
        label: $localize`:@@featureUpdateManager-factExitCode:Exit code`,
        value: run.exitCode,
        mono: true,
      },
    ];
  }

  runTitle(run: UpdateManagerRun): string {
    const action = this.actionLabels[run.action];

    if (run.action === 'upgrade' && run.option) {
      return `${action} (${this.scopeLabels[run.option] ?? run.option})`;
    }

    return action;
  }

  runStatus(run: UpdateManagerRun): FpcTableState {
    const icon =
      run.status === 'running' ? 'arrow-repeat' : run.status === 'completed' ? 'check-circle-fill' : 'x-circle-fill';

    return { label: this.statusLabels[run.status], tone: runTone(run.status), icon };
  }

  historyChanges(entry: UpdateManagerHistoryEntry): string {
    const parts: string[] = [];

    if (entry.installed > 0)
      parts.push($localize`:@@featureUpdateManager-changesInstalled:${entry.installed}:count: installed`);

    if (entry.upgraded > 0)
      parts.push($localize`:@@featureUpdateManager-changesUpgraded:${entry.upgraded}:count: upgraded`);

    if (entry.removed > 0)
      parts.push($localize`:@@featureUpdateManager-changesRemoved:${entry.removed}:count: removed`);

    return parts.join(', ') || entry.actions || '';
  }

  formatDateTime(value: string): string {
    // The console's one date-time format (fpcDate 'datetime': no seconds).
    return fpcFormatDateTime(value, this.locale, value);
  }

  private start(key: string, request: UpdateManagerTaskRequest): void {
    this.facade.startTask(key, request);
  }

  private ask(confirmation: PendingConfirmation): void {
    this.confirmation.set(confirmation);
    this.confirmOpen.set(true);
  }

  private listPreview(packages: readonly string[]): string {
    return packages.length > 8 ? `${packages.slice(0, 8).join(', ')}, …` : packages.join(', ');
  }

  private managerRow(manager: UpdateManagerManager): UpdateManagerRow {
    const label = this.managerLabels[manager.manager];
    // Pending updates are a counter (at the row end); "not checked" and "up to date" are states (icon badge).
    const state = manager.listingFailed
      ? $localize`:@@featureUpdateManager-listingFailed:Not checked`
      : manager.pendingCount === 0
        ? $localize`:@@featureUpdateManager-upToDate:Up to date`
        : null;
    const meta =
      manager.securityCount > 0
        ? $localize`:@@featureUpdateManager-rowMetaSecurity:${manager.pendingCount}:count: updates, ${manager.securityCount}:security: security`
        : $localize`:@@featureUpdateManager-rowMetaUpdates:${manager.pendingCount}:count: updates`;

    return {
      ref: { type: 'manager', id: manager.manager },
      title: label,
      meta,
      state: state
        ? {
            label: state,
            tone: managerTone(manager),
            icon: manager.listingFailed ? 'question-circle' : 'check-circle-fill',
          }
        : null,
      counter: state
        ? null
        : { label: String(manager.pendingCount), tone: manager.securityCount > 0 ? 'warning' : null },
      haystack: `${manager.manager} ${label}`.toLowerCase(),
    };
  }

  private unsupportedRow(manager: UpdateManagerUnsupportedManager): UpdateManagerRow {
    const label = this.managerLabels[manager];

    return {
      ref: { type: 'unsupported', id: manager },
      title: label,
      meta: $localize`:@@featureUpdateManager-rowMetaUnsupported:Detected, not managed`,
      state: { label: $localize`:@@featureUpdateManager-readOnly:Read only`, tone: 'neutral', icon: 'lock' },
      haystack: `${manager} ${label}`.toLowerCase(),
    };
  }

  private runRow(run: UpdateManagerRun): UpdateManagerRow {
    const title = this.runTitle(run);
    const manager = run.manager ? this.managerLabels[run.manager] : null;

    return {
      ref: { type: 'run', id: run.id },
      title,
      meta: [manager, this.formatDateTime(run.startedAt)].filter(Boolean).join(', '),
      state: this.runStatus(run),
      haystack: `${title} ${manager ?? ''} ${run.packages.join(' ')}`.toLowerCase(),
    };
  }

  private enterIfReady(): void {
    const subscriptionId = this.subscriptionId?.trim() ?? '';
    const itemId = this.itemId?.trim() ?? '';

    if (!subscriptionId || !itemId) {
      return;
    }

    const key = `${this.adminMode}:${subscriptionId}:${itemId}`;

    if (key === this.enteredKey) {
      return;
    }

    this.enteredKey = key;
    this.facade.enter(subscriptionId, itemId, this.adminMode);
  }
}
