import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  LOCALE_ID,
  computed,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { contributorPageLink } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcLaneHeaderComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { map, merge } from 'rxjs';

import { BackupHistoryComponent } from '../../components/backup-history/backup-history.component';
import { BackupPlanModalComponent } from '../../components/backup-plan-modal/backup-plan-modal.component';
import { BackupRecoveryKitModalComponent } from '../../components/backup-recovery-kit-modal/backup-recovery-kit-modal.component';
import { BackupRestoresComponent } from '../../components/backup-restores/backup-restores.component';
import { BACKUP_TARGETS_PAGE_ID } from '../../constants/backup-manager.constants';
import { PLAN_STATE_TONES } from '../../constants/backup-tones.constants';
import { backupReasonText } from '../../labels/backup-errors.labels';
import { planStateLabels, scheduleText, contentsText } from '../../labels/backup-manager.labels';
import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import type { BackupPlan } from '../../types/backup-manager.types';

type View = 'plans' | 'backups' | 'restores';

/** Service tab "Backups": plans with their state, the backups of the service and restores to it. */
@Component({
  selector: 'decabill-backups-tab',
  imports: [
    BackupHistoryComponent,
    BackupPlanModalComponent,
    BackupRecoveryKitModalComponent,
    BackupRestoresComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcLaneHeaderComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
    RouterLink,
  ],
  templateUrl: './backups-tab.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupsTabComponent {
  private readonly facade = inject(BackupManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly locale = inject(LOCALE_ID);

  readonly subscriptionId = input('');
  readonly itemId = input('');
  readonly adminMode = input(false);

  readonly states = planStateLabels();
  readonly t = {
    plans: $localize`:@@backup-manager-plans:Plans`,
    backups: $localize`:@@backup-manager-navBackups:Backups`,
    restores: $localize`:@@backup-manager-restores:Restores`,
    search: $localize`:@@backup-manager-search:Search`,
    noPlans: $localize`:@@backup-manager-noPlans:No backup plans. This service is not being backed up.`,
    create: $localize`:@@backup-manager-createPlan:Add backup plan`,
    recoveryKit: $localize`:@@backup-manager-recoveryKit:Recovery kit`,
    noTarget: $localize`:@@backup-manager-noTargetWarning:There is no backup target yet, so nothing is being backed up. Backups start on their own once a target exists.`,
    addTarget: $localize`:@@backup-manager-openTargets:Set up a backup target`,
    installing: $localize`:@@backup-manager-toolsInstalling:The backup tools are being installed on the server.`,
    toolsFailed: $localize`:@@backup-manager-toolsFailed:The backup tools could not be installed on the server. Backups cannot run until this succeeds.`,
    retry: $localize`:@@backup-manager-retry:Try again`,
    retried: $localize`:@@backup-manager-toolsRetried:The installation has started again.`,
    suspended: $localize`:@@backup-manager-suspended:The service is suspended. Backups are paused until it is active again.`,
    colName: $localize`:@@backup-manager-name:Name`,
    colContents: $localize`:@@backup-manager-contents:Contents`,
    colTarget: $localize`:@@backup-manager-target:Target`,
    colSchedule: $localize`:@@backup-manager-schedule:Schedule`,
    colState: $localize`:@@backup-manager-status:Status`,
    colLast: $localize`:@@backup-manager-lastSuccess:Last backup`,
    colNext: $localize`:@@backup-manager-nextRun:Next backup`,
    defaultTarget: $localize`:@@backup-manager-default:Default`,
    runNow: $localize`:@@backup-manager-runNow:Back up now`,
    edit: $localize`:@@backup-manager-edit:Edit`,
    delete: $localize`:@@backup-manager-deletePlan:Delete plan`,
    deleteText: $localize`:@@backup-manager-deletePlanText:Backups made with this plan are kept and can still be restored. No new ones are made.`,
    started: $localize`:@@backup-manager-backupStarted:The backup has started. The Backups list shows its progress.`,
    planDeleted: $localize`:@@backup-manager-planDeleted:The backup plan was deleted.`,
  };

  readonly view = signal<View>('plans');
  readonly overview = toSignal(this.facade.value$('overview'), { initialValue: null });
  private readonly planTargets = toSignal(this.facade.value$('planTargets'), { initialValue: null });
  readonly targets = computed(() => this.planTargets() ?? []);
  readonly loading = toSignal(this.facade.loading$('overview'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('overview'), { initialValue: null });
  readonly searchQuery = signal('');
  readonly selected = signal<BackupPlan | null>(null);
  readonly planOpen = signal(false);
  readonly deleteOpen = signal(false);
  readonly kitOpen = signal(false);
  readonly retrying = toSignal(this.facade.busy$('retrySetup'), { initialValue: false });
  /** The dialog opens as soon as its targets are there. */
  private nextPlan: BackupPlan | null = null;

  readonly plans = computed(() => this.overview()?.plans ?? []);

  readonly columns: FpcTableColumn<BackupPlan>[] = [
    { id: 'name', label: this.t.colName, value: (row) => row.name, required: true },
    { id: 'contents', label: this.t.colContents, value: (row) => contentsText(row.contents), priority: 2 },
    { id: 'target', label: this.t.colTarget, value: (row) => row.effectiveTargetName ?? '' },
    { id: 'schedule', label: this.t.colSchedule, value: (row) => scheduleText(row.schedule, this.locale), priority: 2 },
    {
      id: 'state',
      label: this.t.colState,
      type: 'state',
      value: (row) => this.states[row.state],
      state: (row) => ({
        label:
          row.state === 'failed' && row.lastError
            ? `${this.states.failed}: ${backupReasonText(row.lastError)}`
            : this.states[row.state],
        tone: PLAN_STATE_TONES[row.state],
        ...(row.state === 'running' ? { icon: 'hourglass-split' } : {}),
      }),
    },
    { id: 'last', label: this.t.colLast, value: (row) => this.date(row.lastSuccessAt), priority: 3 },
    { id: 'next', label: this.t.colNext, value: (row) => this.date(row.nextRunAt), priority: 3 },
  ];

  constructor() {
    // Another service starts with its plans.
    effect(() => {
      if (!this.subscriptionId() || !this.itemId()) return;

      this.adminMode();
      untracked(() => {
        this.view.set('plans');
        this.load(true);
      });
    });
    this.facade
      .loaded$('planTargets')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.selected.set(this.nextPlan);
        this.planOpen.set(true);
      });
    merge(
      this.facade.changed$('runPlan').pipe(map(() => this.t.started)),
      this.facade.changed$('deletePlan').pipe(map(() => this.t.planDeleted)),
      this.facade.changed$('retrySetup').pipe(map(() => this.t.retried)),
    )
      .pipe(takeUntilDestroyed())
      .subscribe((message) => {
        this.notify.success(message);
        this.reload();
      });
    merge(
      this.facade.loadFailed$('planTargets'),
      this.facade.refused$('runPlan', 'deletePlan', 'retrySetup').pipe(map(({ message }) => message)),
    )
      .pipe(takeUntilDestroyed())
      .subscribe((message) => this.notify.error(message));
    inject(DestroyRef).onDestroy(() => this.facade.closeView('tab'));
  }

  readonly rowMenu = (row: BackupPlan): FpcMenuItem[] => [
    {
      id: 'run',
      label: this.t.runNow,
      icon: 'play-circle',
      disabled: row.state === 'running' || !row.effectiveTargetId || !!this.overview()?.suspended,
    },
    { id: 'edit', label: this.t.edit, icon: 'pencil' },
    { id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true },
  ];

  setView(view: string): void {
    this.view.set(view as View);

    if (view === 'plans') this.reload();
  }

  targetsLink(): string[] {
    return contributorPageLink(this.adminMode() ? 'admin' : 'customer', BACKUP_TARGETS_PAGE_ID);
  }

  reload(): void {
    this.load(false);
  }

  openPlan(plan: BackupPlan | null): void {
    this.nextPlan = plan;
    this.facade.load({ kind: 'planTargets', userId: this.overview()?.userId, admin: this.adminMode() });
  }

  onRowAction(row: BackupPlan, action: string): void {
    switch (action) {
      case 'run':
        this.facade.change({ kind: 'runPlan', planId: row.id, ...this.service() });
        break;
      case 'edit':
        this.openPlan(row);
        break;
      case 'delete':
        this.selected.set(row);
        this.deleteOpen.set(true);
        break;
    }
  }

  confirmDelete(): void {
    const row = this.selected();

    this.deleteOpen.set(false);

    if (row) this.facade.change({ kind: 'deletePlan', planId: row.id, ...this.service() });
  }

  retrySetup(): void {
    this.facade.change({ kind: 'retrySetup', ...this.service() });
  }

  private service(): { subscriptionId: string; itemId: string; admin: boolean } {
    return { subscriptionId: this.subscriptionId(), itemId: this.itemId(), admin: this.adminMode() };
  }

  /** `reset`: another service, whose plans must not be mixed up with the old ones. */
  private load(reset: boolean): void {
    if (!this.subscriptionId() || !this.itemId()) return;

    this.facade.load({ kind: 'overview', ...this.service() }, { reset });
  }

  private date(value: string | null): string {
    return value ? formatDate(value, 'medium', this.locale) : '';
  }
}
