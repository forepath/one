import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  LOCALE_ID,
  OnChanges,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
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
import { type Observable, type Subscription, timer } from 'rxjs';

import { contributorPageLink } from '../../contributor-ui.registry';
import { BackupHistoryComponent } from '../backup-history/backup-history.component';
import { BACKUP_TARGETS_PAGE_ID, BACKUPS_POLL_MS } from '../backup-manager.constants';
import {
  PLAN_STATE_TONES,
  backupErrorMessage,
  backupReasonText,
  contentsText,
  planStateLabels,
  scheduleText,
} from '../backup-manager.labels';
import { BackupManagerService } from '../backup-manager.service';
import type { BackupPlan, BackupServiceOverview, BackupTarget } from '../backup-manager.types';
import { BackupPlanModalComponent } from '../backup-plan-modal/backup-plan-modal.component';
import { BackupRecoveryKitModalComponent } from '../backup-recovery-kit-modal/backup-recovery-kit-modal.component';
import { BackupRestoresComponent } from '../backup-restores/backup-restores.component';

type View = 'plans' | 'backups' | 'restores';

/** Service tab "Backups": plans with their state, the backups of the service and restores to it. */
@Component({
  selector: 'framework-backups-tab',
  standalone: true,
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
export class BackupsTabComponent implements OnInit, OnChanges {
  private readonly service = inject(BackupManagerService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  @Input() subscriptionId = '';
  @Input() itemId = '';
  @Input() adminMode = false;

  readonly states = planStateLabels();
  readonly t = {
    plans: $localize`:@@featureBackups-plans:Plans`,
    backups: $localize`:@@featureBackups-navBackups:Backups`,
    restores: $localize`:@@featureBackups-restores:Restores`,
    search: $localize`:@@featureBackups-search:Search`,
    noPlans: $localize`:@@featureBackups-noPlans:No backup plans. This service is not being backed up.`,
    create: $localize`:@@featureBackups-createPlan:Add backup plan`,
    recoveryKit: $localize`:@@featureBackups-recoveryKit:Recovery kit`,
    noTarget: $localize`:@@featureBackups-noTargetWarning:There is no backup target yet, so nothing is being backed up. Backups start on their own once a target exists.`,
    addTarget: $localize`:@@featureBackups-openTargets:Set up a backup target`,
    installing: $localize`:@@featureBackups-toolsInstalling:The backup tools are being installed on the server.`,
    toolsFailed: $localize`:@@featureBackups-toolsFailed:The backup tools could not be installed on the server. Backups cannot run until this succeeds.`,
    retry: $localize`:@@featureBackups-retry:Try again`,
    retried: $localize`:@@featureBackups-toolsRetried:The installation has started again.`,
    suspended: $localize`:@@featureBackups-suspended:The service is suspended. Backups are paused until it is active again.`,
    colName: $localize`:@@featureBackups-name:Name`,
    colContents: $localize`:@@featureBackups-contents:Contents`,
    colTarget: $localize`:@@featureBackups-target:Target`,
    colSchedule: $localize`:@@featureBackups-schedule:Schedule`,
    colState: $localize`:@@featureBackups-status:Status`,
    colLast: $localize`:@@featureBackups-lastSuccess:Last backup`,
    colNext: $localize`:@@featureBackups-nextRun:Next backup`,
    defaultTarget: $localize`:@@featureBackups-default:Default`,
    runNow: $localize`:@@featureBackups-runNow:Back up now`,
    edit: $localize`:@@featureBackups-edit:Edit`,
    delete: $localize`:@@featureBackups-deletePlan:Delete plan`,
    deleteText: $localize`:@@featureBackups-deletePlanText:Backups made with this plan are kept and can still be restored. No new ones are made.`,
    started: $localize`:@@featureBackups-backupStarted:The backup has started. The Backups list shows its progress.`,
    planDeleted: $localize`:@@featureBackups-planDeleted:The backup plan was deleted.`,
  };

  readonly view = signal<View>('plans');
  readonly overview = signal<BackupServiceOverview | null>(null);
  readonly targets = signal<BackupTarget[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly selected = signal<BackupPlan | null>(null);
  readonly planOpen = signal(false);
  readonly deleteOpen = signal(false);
  readonly kitOpen = signal(false);
  readonly retrying = signal(false);
  private poll: Subscription | null = null;
  private enteredKey = '';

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

  ngOnInit(): void {
    this.enter();
  }

  ngOnChanges(): void {
    this.enter();
  }

  setView(view: string): void {
    this.view.set(view as View);

    if (view === 'plans') this.reload();
  }

  targetsLink(): string[] {
    return contributorPageLink(this.adminMode ? 'admin' : 'customer', BACKUP_TARGETS_PAGE_ID);
  }

  reload(): void {
    if (!this.subscriptionId || !this.itemId) return;

    this.loading.set(true);
    this.service
      .overview(this.subscriptionId, this.itemId, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.loading.set(false);
          this.error.set(null);
          this.overview.set(overview);
          this.schedulePoll(overview);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(backupErrorMessage(error));
        },
      });
  }

  openPlan(plan: BackupPlan | null): void {
    this.service
      .targets(this.adminMode, this.overview()?.userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (targets) => {
          this.targets.set(targets);
          this.selected.set(plan);
          this.planOpen.set(true);
        },
        error: (error: unknown) => this.notify.error(backupErrorMessage(error)),
      });
  }

  onRowAction(row: BackupPlan, action: string): void {
    switch (action) {
      case 'run':
        this.run(this.service.runPlan(this.subscriptionId, this.itemId, row.id, this.adminMode), this.t.started);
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

    if (row) {
      this.run(this.service.deletePlan(this.subscriptionId, this.itemId, row.id, this.adminMode), this.t.planDeleted);
    }
  }

  retrySetup(): void {
    this.retrying.set(true);
    this.run(this.service.retrySetup(this.subscriptionId, this.itemId, this.adminMode), this.t.retried);
  }

  private run(request: Observable<unknown>, message: string): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.retrying.set(false);
        this.notify.success(message);
        this.reload();
      },
      error: (error: unknown) => {
        this.retrying.set(false);
        this.notify.error(backupErrorMessage(error));
      },
    });
  }

  private date(value: string | null): string {
    return value ? formatDate(value, 'medium', this.locale) : '';
  }

  private enter(): void {
    const key = `${this.adminMode}:${this.subscriptionId}:${this.itemId}`;

    if (!this.subscriptionId || !this.itemId || key === this.enteredKey) return;

    this.enteredKey = key;
    this.view.set('plans');
    this.overview.set(null);
    this.reload();
  }

  private schedulePoll(overview: BackupServiceOverview): void {
    this.poll?.unsubscribe();
    this.poll = null;

    if (overview.toolsStatus === 'installing' || overview.plans.some((plan) => plan.state === 'running')) {
      this.poll = timer(BACKUPS_POLL_MS)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.reload());
    }
  }
}
