import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  LOCALE_ID,
  OnChanges,
  OnInit,
  SimpleChanges,
  computed,
  effect,
  inject,
  signal,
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
  FpcTruncateTitleDirective,
  type FpcBadgeTone,
  type FpcTableState,
  type FpcKeyValueItem,
  fpcFormatDateTime,
} from '@forepath/shared/frontend/ui-components';

import { toastContributorFeedback } from '../../contributor-feedback';
import type {
  AntivirusFinding,
  AntivirusFindingAction,
  AntivirusQuarantineAction,
  AntivirusQuarantineEntry,
  AntivirusRequest,
  AntivirusScan,
  AntivirusScannerMode,
  AntivirusScanTarget,
  AntivirusScheduleFrequency,
  AntivirusSelection,
  AntivirusStatus,
} from '../antivirus.types';
import { AntivirusFacade } from '../state/antivirus.facade';

import {
  filterScans,
  formatBytes,
  formatCount,
  parseScanPaths,
  scanStatusTone,
  signatureState,
  type AntivirusSignatureState,
} from './antivirus-tab.utils';

/** Action waiting for confirmation (delete, quarantine, restore, cancel). */
interface PendingConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  run: () => void;
}

interface SidebarRow {
  selection: AntivirusSelection;
  title: string;
  meta: string | null;
  count: number | null;
  state: FpcTableState | null;
  testId: string;
}

interface SidebarGroup {
  key: 'status' | 'scans' | 'quarantine' | 'schedule';
  title: string;
  rows: SidebarRow[];
}

@Component({
  selector: 'framework-antivirus-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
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
    FpcTruncateTitleDirective,
  ],
  templateUrl: './antivirus-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './antivirus-tab.component.scss',
})
export class AntivirusTabComponent implements OnInit, OnChanges {
  @Input({ required: true }) subscriptionId!: string;
  @Input({ required: true }) itemId!: string;
  @Input() adminMode = false;

  private readonly facade = inject(AntivirusFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private enteredKey = '';

  readonly formatBytes = formatBytes;

  readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  readonly selection = toSignal(this.facade.selection$, { initialValue: null });
  readonly scan = toSignal(this.facade.scan$, { initialValue: null });
  readonly quarantine = toSignal(this.facade.quarantine$, { initialValue: null });
  readonly loadingOverview = toSignal(this.facade.loadingOverview$, { initialValue: false });
  readonly loadingScan = toSignal(this.facade.loadingScan$, { initialValue: false });
  readonly loadingQuarantine = toSignal(this.facade.loadingQuarantine$, { initialValue: false });
  readonly pendingKey = toSignal(this.facade.pendingKey$, { initialValue: null as string | null });
  readonly sectionError = toSignal(this.facade.sectionError$, { initialValue: null as string | null });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  readonly setupRunning = toSignal(this.facade.setupRunning$, { initialValue: false });
  readonly scanRunning = toSignal(this.facade.scanRunning$, { initialValue: false });

  /** Mobile drawer; closed by default. Desktop always shows the sidebar via CSS. */
  readonly sidebarOpen = signal(false);
  readonly searchQuery = signal('');
  readonly confirmation = signal<PendingConfirmation | null>(null);
  readonly confirmOpen = signal(false);

  // Start scan dialog.
  readonly scanDialogOpen = signal(false);
  scanTarget: AntivirusScanTarget = 'full';
  scanPathsText = '';

  // Paths of the start scan dialog (validated while typing).
  private readonly scanPathsTextSignal = signal('');
  readonly scanPathsCheck = computed(() => parseScanPaths(this.scanPathsTextSignal()));

  // Settings form (filled from the status).
  scannerModeValue: AntivirusScannerMode = 'on-demand';
  checksPerDayValue = '';

  // Schedule form (filled from the status).
  scheduleFrequency: AntivirusScheduleFrequency = 'off';
  scheduleTime = '03:00';
  scheduleWeekday = '1';
  scheduleTarget: AntivirusScanTarget = 'full';
  schedulePathsText = '';
  private formsFilledAt: string | null = null;

  readonly status = computed(() => this.overview()?.status ?? null);
  readonly installed = computed(() => this.status()?.installed === true);
  readonly signatures = computed<AntivirusSignatureState>(() => signatureState(this.status()));
  /** The details column shows once a section is open. */
  readonly showMain = computed(() => this.installed() && this.selection() != null);

  readonly searchPlaceholder = $localize`:@@featureAntivirus-search:Search`;
  readonly refreshLabel = $localize`:@@featureAntivirus-refresh:Refresh`;
  readonly newScanLabel = $localize`:@@featureAntivirus-newScan:Start scan`;
  readonly headerActionsLabel = $localize`:@@featureAntivirus-headerActionsAria:Antivirus actions`;
  readonly updateSignaturesLabel = $localize`:@@featureAntivirus-updateSignatures:Update signatures`;
  readonly cancelScanLabel = $localize`:@@featureAntivirus-cancelScan:Stop scan`;
  readonly quarantineLabel = $localize`:@@featureAntivirus-quarantine:Move to quarantine`;
  readonly deleteFileLabel = $localize`:@@featureAntivirus-deleteFile:Delete file`;
  readonly restoreLabel = $localize`:@@featureAntivirus-restore:Restore`;
  readonly findingActionsLabel = $localize`:@@featureAntivirus-findingActionsAria:Finding actions`;
  readonly notInstalledText = $localize`:@@featureAntivirus-notInstalled:ClamAV is not installed on this server.`;
  readonly installingText = $localize`:@@featureAntivirus-installing:Installing ClamAV. This can take a few minutes; the status refreshes on its own.`;
  readonly memoryHint = $localize`:@@featureAntivirus-memoryHint:The resident scanner keeps about 1.2 GB of signatures in memory: on servers with less than 3 GB, scan on demand.`;
  readonly checksError = $localize`:@@featureAntivirus-checksError:Enter a whole number from 1 to 50.`;
  readonly noFindingsText = $localize`:@@featureAntivirus-noFindings:No infected files found.`;
  readonly findingsPendingText = $localize`:@@featureAntivirus-findingsPending:Findings appear once the scan is finished.`;
  readonly scanDialogTitle = $localize`:@@featureAntivirus-scanDialogTitle:Start scan`;

  readonly weekdays = [
    { value: '1', label: $localize`:@@featureAntivirus-weekdayMon:Monday` },
    { value: '2', label: $localize`:@@featureAntivirus-weekdayTue:Tuesday` },
    { value: '3', label: $localize`:@@featureAntivirus-weekdayWed:Wednesday` },
    { value: '4', label: $localize`:@@featureAntivirus-weekdayThu:Thursday` },
    { value: '5', label: $localize`:@@featureAntivirus-weekdayFri:Friday` },
    { value: '6', label: $localize`:@@featureAntivirus-weekdaySat:Saturday` },
    { value: '7', label: $localize`:@@featureAntivirus-weekdaySun:Sunday` },
  ];

  readonly groups = computed<SidebarGroup[]>(() => {
    const overview = this.overview();

    if (!overview?.status.installed) return [];

    const query = this.searchQuery().trim().toLowerCase();
    const matches = (text: string) => !query || text.toLowerCase().includes(query);
    const groups: SidebarGroup[] = [];
    const statusRow = this.statusRow(overview.status);
    const scans = filterScans(overview.scans, query, (scan) => this.scanHaystack(scan));
    const quarantineRow: SidebarRow = {
      selection: { type: 'quarantine' },
      title: $localize`:@@featureAntivirus-quarantineRow:Quarantined files`,
      meta: null,
      count: overview.status.quarantineCount,
      state: null,
      testId: 'antivirus-row-quarantine',
    };
    const scheduleRow: SidebarRow = {
      selection: { type: 'schedule' },
      title: $localize`:@@featureAntivirus-scheduleRow:Scheduled scans`,
      meta: this.scheduleSummary(overview.status),
      count: null,
      state: null,
      testId: 'antivirus-row-schedule',
    };

    if (matches(`${statusRow.title} ${statusRow.meta ?? ''}`)) {
      groups.push({
        key: 'status',
        title: $localize`:@@featureAntivirus-groupStatus:Status`,
        rows: [statusRow],
      });
    }

    if (scans.length > 0 || !query) {
      groups.push({
        key: 'scans',
        title: $localize`:@@featureAntivirus-groupScans:Scans`,
        rows: scans.map((scan) => this.scanRow(scan)),
      });
    }

    if (matches(quarantineRow.title)) {
      groups.push({
        key: 'quarantine',
        title: $localize`:@@featureAntivirus-groupQuarantine:Quarantine`,
        rows: [quarantineRow],
      });
    }

    if (matches(`${scheduleRow.title} ${scheduleRow.meta ?? ''}`)) {
      groups.push({
        key: 'schedule',
        title: $localize`:@@featureAntivirus-groupSchedule:Schedule`,
        rows: [scheduleRow],
      });
    }

    return groups;
  });

  readonly statusFacts = computed<FpcKeyValueItem[]>(() => {
    const status = this.status();

    if (!status) return [];

    return [
      {
        key: 'engine',
        label: $localize`:@@featureAntivirus-factEngine:ClamAV version`,
        value: status.engineVersion ?? '-',
        mono: true,
      },
      { key: 'signatures', label: $localize`:@@featureAntivirus-factSignatures:Signatures`, value: null },
      {
        key: 'updated',
        label: $localize`:@@featureAntivirus-factUpdated:Last signature update`,
        value: this.formatDateTime(status.signaturesUpdatedAt),
      },
      { key: 'updater', label: $localize`:@@featureAntivirus-factUpdater:Automatic updates`, value: null },
      { key: 'scanner', label: $localize`:@@featureAntivirus-factScanner:Scanner`, value: null },
      {
        key: 'memory',
        label: $localize`:@@featureAntivirus-factMemory:Server memory`,
        value: formatBytes(status.memoryTotalBytes),
      },
    ];
  });

  readonly scanFacts = computed<FpcKeyValueItem[]>(() => {
    const scan = this.scan();

    if (!scan) return [];

    return [
      { key: 'kind', label: $localize`:@@featureAntivirus-factKind:Trigger`, value: this.kindLabel(scan) },
      { key: 'target', label: $localize`:@@featureAntivirus-factTarget:Target`, value: this.targetLabel(scan.paths) },
      {
        key: 'startedAt',
        label: $localize`:@@featureAntivirus-factStartedAt:Started`,
        value: this.formatDateTime(scan.startedAt),
      },
      {
        key: 'finishedAt',
        label: $localize`:@@featureAntivirus-factFinishedAt:Finished`,
        value: scan.finishedAt ? this.formatDateTime(scan.finishedAt) : '-',
      },
      {
        key: 'scannedFiles',
        label: $localize`:@@featureAntivirus-factScannedFiles:Scanned files`,
        value: formatCount(scan.scannedFiles, this.locale),
        // The resident scanner (clamdscan) prints no file count.
        hint:
          scan.scannedFiles == null && scan.status !== 'running'
            ? $localize`:@@featureAntivirus-scannedFilesUnknown:Not reported by the resident scanner`
            : null,
      },
      {
        key: 'infectedFiles',
        label: $localize`:@@featureAntivirus-factInfectedFiles:Infected files`,
        value: formatCount(scan.infectedFiles, this.locale),
      },
    ];
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.facade.clear());
    // Action results and failures are toasts (and land in the notification center).
    toastContributorFeedback({
      notify: this.notify,
      destroyRef: this.destroyRef,
      error$: this.facade.actionError$,
      notice$: this.facade.notice$,
      clear: () => this.facade.clearNotice(),
    });

    // Fill the settings and schedule forms from the status (once per collection, never while editing).
    effect(() => {
      const status = this.status();

      if (!status || this.formsFilledAt === status.collectedAt) return;

      if (this.formsFilledAt === null || this.pendingKey() === null) {
        this.formsFilledAt = status.collectedAt;
        this.scannerModeValue = status.scannerMode ?? (status.daemonRecommended ? 'daemon' : 'on-demand');
        this.checksPerDayValue = status.updater.checksPerDay != null ? String(status.updater.checksPerDay) : '';
        this.scheduleFrequency = status.schedule.frequency;
        this.scheduleTime = status.schedule.time;
        this.scheduleWeekday = String(status.schedule.weekday);
        this.scheduleTarget = status.schedule.paths.length > 0 ? 'paths' : 'full';
        this.schedulePathsText = status.schedule.paths.join('\n');
      }
    });
  }

  ngOnInit(): void {
    this.enterIfReady();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['subscriptionId'] && !changes['itemId'] && !changes['adminMode']) return;

    this.enterIfReady();
  }

  // ---- Navigation ----

  open(selection: AntivirusSelection): void {
    this.facade.select(selection);
    this.sidebarOpen.set(false);
  }

  isActive(selection: AntivirusSelection): boolean {
    const current = this.selection();

    if (!current || current.type !== selection.type) return false;

    return current.type !== 'scan' || (selection.type === 'scan' && current.id === selection.id);
  }

  refresh(): void {
    this.facade.reload();

    if (this.selection()?.type === 'quarantine') {
      this.facade.reloadQuarantine();
    }
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((open) => !open);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  isPending(key: string): boolean {
    return this.pendingKey() === key;
  }

  // ---- Setup ----

  install(): void {
    this.facade.run({ kind: 'install' }, 'install');
  }

  // ---- Signatures and settings ----

  updateSignatures(): void {
    this.facade.run({ kind: 'updateSignatures' }, 'signatures');
  }

  checksPerDayValid(): boolean {
    if (!this.checksPerDayValue.trim()) return true;

    const value = Number(this.checksPerDayValue);

    return Number.isInteger(value) && value >= 1 && value <= 50;
  }

  saveSettings(): void {
    const status = this.status();

    if (!status || !this.checksPerDayValid()) return;

    const checks = this.checksPerDayValue.trim() ? Number(this.checksPerDayValue) : undefined;
    const input = {
      ...(this.scannerModeValue !== status.scannerMode ? { scannerMode: this.scannerModeValue } : {}),
      ...(checks !== undefined && checks !== status.updater.checksPerDay ? { checksPerDay: checks } : {}),
    };

    if (Object.keys(input).length === 0) return;

    this.facade.run({ kind: 'settings', input }, 'settings');
  }

  // ---- Scans ----

  openScanDialog(): void {
    this.scanTarget = 'full';
    this.scanPathsText = '';
    this.scanPathsTextSignal.set('');
    this.scanDialogOpen.set(true);
  }

  onScanPathsChange(value: string): void {
    this.scanPathsText = value;
    this.scanPathsTextSignal.set(value);
  }

  scanDialogValid(): boolean {
    if (this.scanTarget === 'full') return true;

    const check = this.scanPathsCheck();

    return check.error === null && check.paths.length > 0;
  }

  startScan(): void {
    if (!this.scanDialogValid()) return;

    const request: AntivirusRequest =
      this.scanTarget === 'full'
        ? { kind: 'startScan', input: { target: 'full' } }
        : { kind: 'startScan', input: { target: 'paths', paths: this.scanPathsCheck().paths } };

    this.scanDialogOpen.set(false);
    this.facade.run(request, 'scan');
  }

  cancelScan(scan: AntivirusScan): void {
    this.ask({
      title: this.cancelScanLabel,
      message: $localize`:@@featureAntivirus-cancelScanText:The scan stops right away; files scanned so far are not reported.`,
      confirmLabel: this.cancelScanLabel,
      danger: true,
      run: () => this.facade.run({ kind: 'cancelScan', scanId: scan.id }, `cancel:${scan.id}`),
    });
  }

  findingAction(scanId: string, finding: AntivirusFinding, action: AntivirusFindingAction): void {
    const quarantine = action === 'quarantine';

    this.ask({
      title: quarantine ? this.quarantineLabel : this.deleteFileLabel,
      message: quarantine
        ? $localize`:@@featureAntivirus-quarantineText:${finding.path}:path: is moved into the quarantine on the server, where nothing can run it. It can be restored later.`
        : $localize`:@@featureAntivirus-deleteFileText:${finding.path}:path: is deleted from the server. This cannot be undone.`,
      confirmLabel: quarantine ? this.quarantineLabel : this.deleteFileLabel,
      danger: !quarantine,
      run: () => this.facade.run({ kind: 'finding', scanId, findingId: finding.id, action }, `finding:${finding.id}`),
    });
  }

  quarantineAction(entry: AntivirusQuarantineEntry, action: AntivirusQuarantineAction): void {
    const restore = action === 'restore';

    this.ask({
      title: restore ? this.restoreLabel : this.deleteFileLabel,
      message: restore
        ? $localize`:@@featureAntivirus-restoreText:${entry.path}:path: is put back in its original place. Only restore files you are sure are safe.`
        : $localize`:@@featureAntivirus-deleteQuarantinedText:${entry.path}:path: is deleted from the quarantine. This cannot be undone.`,
      confirmLabel: restore ? this.restoreLabel : this.deleteFileLabel,
      danger: true,
      run: () => this.facade.run({ kind: 'quarantine', entryId: entry.id, action }, `quarantine:${entry.id}`),
    });
  }

  // ---- Schedule ----

  scheduleValid(): boolean {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(this.scheduleTime)) return false;

    if (this.scheduleTarget === 'full' || this.scheduleFrequency === 'off') return true;

    const check = parseScanPaths(this.schedulePathsText);

    return check.error === null && check.paths.length > 0;
  }

  schedulePathsError(): string | null {
    if (this.scheduleTarget !== 'paths') return null;

    return this.pathsErrorText(parseScanPaths(this.schedulePathsText).error);
  }

  saveSchedule(): void {
    if (!this.scheduleValid()) return;

    const paths = this.scheduleTarget === 'paths' ? parseScanPaths(this.schedulePathsText).paths : [];

    this.facade.run(
      {
        kind: 'schedule',
        input: {
          frequency: this.scheduleFrequency,
          time: this.scheduleTime,
          weekday: Number(this.scheduleWeekday),
          paths,
        },
      },
      'schedule',
    );
  }

  rejectedRecordsText(count: number): string {
    return $localize`:@@featureAntivirus-rejectedRecords:${count}:count: scanner record(s) could not be read safely (for example a file name with a line break) and are not listed. Check those files on the server directly.`;
  }

  pathsErrorText(error: 'invalid' | 'tooMany' | null): string | null {
    if (error === 'tooMany') return $localize`:@@featureAntivirus-pathsTooMany:At most 16 paths.`;

    if (error === 'invalid') {
      return $localize`:@@featureAntivirus-pathsInvalid:Absolute paths only (starting with /), without spaces, . or .. segments.`;
    }

    return null;
  }

  // ---- Confirmation ----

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

  // ---- Labels ----

  signatureBadge(): FpcTableState {
    switch (this.signatures()) {
      case 'current':
        return {
          label: $localize`:@@featureAntivirus-signaturesCurrent:Up to date`,
          tone: 'success',
          icon: 'check-circle-fill',
        };
      case 'outdated':
        return {
          label: $localize`:@@featureAntivirus-signaturesOutdated:Outdated`,
          tone: 'warning',
          icon: 'exclamation-triangle-fill',
        };
      default:
        return {
          label: $localize`:@@featureAntivirus-signaturesMissing:No signatures`,
          tone: 'danger',
          icon: 'x-octagon-fill',
        };
    }
  }

  scanState(scan: Pick<AntivirusScan, 'status' | 'infectedFiles'>): FpcTableState {
    const tone = scanStatusTone(scan);

    switch (scan.status) {
      case 'running':
        return { label: $localize`:@@featureAntivirus-scanRunning:Running`, tone, icon: 'arrow-repeat' };
      case 'failed':
        return { label: $localize`:@@featureAntivirus-scanFailed:Failed`, tone, icon: 'x-circle-fill' };
      case 'canceled':
        return { label: $localize`:@@featureAntivirus-scanCanceled:Stopped`, tone, icon: 'stop-circle' };
      default:
        return scan.infectedFiles > 0
          ? {
              label: $localize`:@@featureAntivirus-scanInfected:${scan.infectedFiles}:count: infected`,
              tone,
              icon: 'bug-fill',
            }
          : { label: $localize`:@@featureAntivirus-scanClean:Clean`, tone, icon: 'check-circle-fill' };
    }
  }

  findingState(finding: AntivirusFinding): { label: string; tone: FpcBadgeTone } {
    switch (finding.state) {
      case 'quarantined':
        return { label: $localize`:@@featureAntivirus-findingQuarantined:Quarantined`, tone: 'warning' };
      case 'deleted':
        return { label: $localize`:@@featureAntivirus-findingDeleted:Deleted`, tone: 'neutral' };
      case 'missing':
        return { label: $localize`:@@featureAntivirus-findingMissing:File gone`, tone: 'neutral' };
      default:
        return { label: $localize`:@@featureAntivirus-findingDetected:Detected`, tone: 'danger' };
    }
  }

  kindLabel(scan: Pick<AntivirusScan, 'kind'>): string {
    return scan.kind === 'scheduled'
      ? $localize`:@@featureAntivirus-kindScheduled:Scheduled`
      : $localize`:@@featureAntivirus-kindManual:Manually`;
  }

  targetLabel(paths: readonly string[]): string {
    return paths.length === 0 ? $localize`:@@featureAntivirus-targetFull:Whole system` : paths.join(', ');
  }

  updaterLabel(status: AntivirusStatus): string {
    if (!status.updater.active) return $localize`:@@featureAntivirus-updaterInactive:Not running`;

    return status.updater.checksPerDay != null
      ? $localize`:@@featureAntivirus-updaterActiveChecks:Active, ${status.updater.checksPerDay}:checks: checks per day`
      : $localize`:@@featureAntivirus-updaterActive:Active`;
  }

  scannerLabel(status: AntivirusStatus): string {
    return status.scannerMode === 'daemon'
      ? status.daemon.active
        ? $localize`:@@featureAntivirus-scannerDaemonActive:Resident scanner (running)`
        : $localize`:@@featureAntivirus-scannerDaemonStopped:Resident scanner (not running, scans load the signatures)`
      : $localize`:@@featureAntivirus-scannerOnDemand:On demand (each scan loads the signatures)`;
  }

  formatDateTime(value: string | null | undefined): string {
    if (!value) return '-';

    // The console's one date-time format (fpcDate 'datetime': no seconds).
    return fpcFormatDateTime(value, this.locale, value);
  }

  // ---- Internals ----

  private statusRow(status: AntivirusStatus): SidebarRow {
    const daily = status.databases.find((db) => db.name === 'daily');

    return {
      selection: { type: 'status' },
      title: 'ClamAV',
      meta: daily?.version
        ? $localize`:@@featureAntivirus-statusRowMeta:Signatures ${daily.version}:version:`
        : (status.engineVersion ?? null),
      count: null,
      state: this.signatureBadge(),
      testId: 'antivirus-row-status',
    };
  }

  private scanRow(scan: AntivirusScan): SidebarRow {
    return {
      selection: { type: 'scan', id: scan.id },
      title: this.formatDateTime(scan.startedAt),
      meta: `${this.kindLabel(scan)}, ${this.targetLabel(scan.paths)}`,
      count: scan.infectedFiles > 0 ? scan.infectedFiles : null,
      state: this.scanState(scan),
      testId: 'antivirus-row-scan',
    };
  }

  private scanHaystack(scan: AntivirusScan): string {
    return `${this.formatDateTime(scan.startedAt)} ${this.kindLabel(scan)} ${this.targetLabel(scan.paths)} ${
      this.scanState(scan).label
    }`;
  }

  private scheduleSummary(status: AntivirusStatus): string {
    const { schedule } = status;

    if (schedule.frequency === 'off') return $localize`:@@featureAntivirus-scheduleOff:Off`;

    if (schedule.frequency === 'daily') {
      return $localize`:@@featureAntivirus-scheduleDaily:Daily at ${schedule.time}:time:`;
    }

    const weekday = this.weekdays.find((day) => day.value === String(schedule.weekday))?.label ?? '';

    return $localize`:@@featureAntivirus-scheduleWeekly:Weekly on ${weekday}:weekday: at ${schedule.time}:time:`;
  }

  private ask(confirmation: PendingConfirmation): void {
    this.confirmation.set(confirmation);
    this.confirmOpen.set(true);
  }

  private enterIfReady(): void {
    const subscriptionId = this.subscriptionId?.trim() ?? '';
    const itemId = this.itemId?.trim() ?? '';

    if (!subscriptionId || !itemId) return;

    const key = `${this.adminMode}:${subscriptionId}:${itemId}`;

    if (key === this.enteredKey) return;

    this.enteredKey = key;
    this.facade.enter(subscriptionId, itemId, this.adminMode);
  }
}
