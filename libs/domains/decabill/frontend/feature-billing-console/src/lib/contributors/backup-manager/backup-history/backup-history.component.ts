import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { type Subscription, timer } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { formatMetricBytes } from '../../../service-detail-page/service-metrics-section/service-metrics.format';
import { dbServerPaging, type DbPageQuery } from '../../../shared/server-paging';
import { BackupDetailsModalComponent } from '../backup-details-modal/backup-details-modal.component';
import { BACKUPS_POLL_MS } from '../backup-manager.constants';
import {
  STATUS_TONES,
  backupErrorMessage,
  backupReasonText,
  contentsText,
  isOpenStatus,
  isUsableBackup,
  statusLabels,
} from '../backup-manager.labels';
import { BackupManagerService } from '../backup-manager.service';
import type { Backup } from '../backup-manager.types';
import { BackupRestoreModalComponent } from '../backup-restore-modal/backup-restore-modal.component';

/** Backups of one service (tab) or of all services (page): details, restore, cancel and delete. */
@Component({
  selector: 'framework-backup-history',
  standalone: true,
  imports: [
    BackupDetailsModalComponent,
    BackupRestoreModalComponent,
    BillingAdminUserSelectComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './backup-history.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupHistoryComponent {
  private readonly service = inject(BackupManagerService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = input(false);
  /** One service only (service tab). */
  readonly itemId = input<string | null>(null);
  /** Admin page: only this customer. */
  readonly userId = model('');
  readonly filtersOpen = signal(false);
  readonly restoreStarted = output<void>();

  readonly statuses = statusLabels();
  readonly t = {
    customer: $localize`:@@featureBackups-customer:Customer`,
    title: $localize`:@@featureBackups-navBackups:Backups`,
    search: $localize`:@@featureBackups-search:Search`,
    empty: $localize`:@@featureBackups-noBackups:No backups yet.`,
    colDate: $localize`:@@featureBackups-date:Date`,
    colService: $localize`:@@featureBackups-service:Service`,
    colPlan: $localize`:@@featureBackups-plan:Plan`,
    colContents: $localize`:@@featureBackups-contents:Contents`,
    colTarget: $localize`:@@featureBackups-target:Target`,
    colStatus: $localize`:@@featureBackups-status:Status`,
    colSize: $localize`:@@featureBackups-size:Size`,
    safety: $localize`:@@featureBackups-safety:Before a restore`,
    deleting: $localize`:@@featureBackups-deleting:Being deleted`,
    details: $localize`:@@featureBackups-details:Details`,
    restore: $localize`:@@featureBackups-restoreAction:Restore`,
    cancelRun: $localize`:@@featureBackups-cancelBackup:Cancel backup`,
    delete: $localize`:@@featureBackups-deleteBackup:Delete backup`,
    deleteText: $localize`:@@featureBackups-deleteBackupText:The backup and its data on the target are deleted. This cannot be undone.`,
    keepData: $localize`:@@featureBackups-keepData:Only remove the entry here and leave the data on the target`,
    cancel: $localize`:@@featureBackups-cancel:Cancel`,
    deleted: $localize`:@@featureBackups-backupDeleted:The backup is being deleted.`,
    canceled: $localize`:@@featureBackups-backupCanceled:The backup was canceled.`,
  };

  readonly rows = signal<Backup[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly selected = signal<Backup | null>(null);
  readonly detailsOpen = signal(false);
  readonly restoreOpen = signal(false);
  readonly deleteOpen = signal(false);
  readonly deleteError = signal<string | null>(null);
  readonly keepData = signal(false);
  readonly busy = signal(false);
  private request: Subscription | null = null;

  readonly paging = dbServerPaging((query) => this.load(query), {
    filters: () => [this.itemId(), this.userId(), this.adminMode()],
  });

  readonly columns = signal<FpcTableColumn<Backup>[]>([]);

  readonly rowMenu = (row: Backup): FpcMenuItem[] => [
    { id: 'details', label: this.t.details, icon: 'info-circle' },
    { id: 'restore', label: this.t.restore, icon: 'arrow-counterclockwise', disabled: !isUsableBackup(row) },
    ...(isOpenStatus(row.status)
      ? [{ id: 'cancel', label: this.t.cancelRun, icon: 'x-circle', dividerBefore: true }]
      : [
          {
            id: 'delete',
            label: this.t.delete,
            icon: 'trash',
            danger: true,
            dividerBefore: true,
            disabled: row.deleting,
          },
        ]),
  ];

  constructor() {
    effect(() => {
      const single = !!this.itemId();

      untracked(() => this.columns.set(this.buildColumns(single)));
    });
  }

  reload(): void {
    this.paging.reload();
  }

  onRowAction(row: Backup, action: string): void {
    this.selected.set(row);

    switch (action) {
      case 'details':
        this.detailsOpen.set(true);
        break;
      case 'restore':
        this.restoreOpen.set(true);
        break;
      case 'delete':
        this.keepData.set(false);
        this.deleteError.set(null);
        this.deleteOpen.set(true);
        break;
      case 'cancel':
        this.service
          .cancelBackup(row.id, this.adminMode())
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.notify.success(this.t.canceled);
              this.reload();
            },
            error: (error: unknown) => this.notify.error(backupErrorMessage(error)),
          });
        break;
    }
  }

  confirmDelete(): void {
    const row = this.selected();

    if (!row) return;

    this.busy.set(true);
    this.deleteError.set(null);
    this.service
      .deleteBackup(row.id, this.keepData(), this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.deleteOpen.set(false);
          this.notify.success(this.t.deleted);
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.deleteError.set(backupErrorMessage(error));
        },
      });
  }

  private load(query: DbPageQuery): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.service
      .backups(
        {
          search: query.search,
          subscriptionItemId: this.itemId(),
          userId: this.userId(),
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.loading.set(false);
          this.error.set(null);
          this.rows.set(page.items);
          this.total.set(page.total);

          if (page.items.some((row) => isOpenStatus(row.status) || row.deleting)) {
            this.request = timer(BACKUPS_POLL_MS)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe(() => this.paging.reload());
          }
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(backupErrorMessage(error));
        },
      });
  }

  private buildColumns(single: boolean): FpcTableColumn<Backup>[] {
    return [
      {
        id: 'date',
        label: this.t.colDate,
        value: (row) => formatDate(row.finishedAt ?? row.startedAt ?? row.queuedAt, 'medium', this.locale),
        required: true,
      },
      ...(single
        ? []
        : [{ id: 'service', label: this.t.colService, value: (row: Backup) => row.serviceName } as const]),
      {
        id: 'plan',
        label: this.t.colPlan,
        value: (row) => (row.kind === 'safety' ? this.t.safety : (row.planName ?? '')),
      },
      { id: 'contents', label: this.t.colContents, value: (row) => contentsText(row.contents), priority: 2 },
      { id: 'target', label: this.t.colTarget, value: (row) => row.targetName ?? '', priority: 2 },
      {
        id: 'status',
        label: this.t.colStatus,
        type: 'state',
        value: (row) => this.statuses[row.status],
        state: (row) => ({
          label: row.deleting
            ? this.t.deleting
            : row.status === 'failed'
              ? `${this.statuses.failed}: ${backupReasonText(row.error)}`
              : row.status === 'running' && row.progress !== null
                ? `${this.statuses.running} (${row.progress} %)`
                : this.statuses[row.status],
          tone: row.deleting ? 'neutral' : STATUS_TONES[row.status],
          ...(isOpenStatus(row.status) || row.deleting ? { icon: 'hourglass-split' } : {}),
        }),
      },
      {
        id: 'size',
        label: this.t.colSize,
        value: (row) => (row.bytesTotal === null ? '' : formatMetricBytes(row.bytesTotal)),
        align: 'end',
        priority: 3,
      },
    ];
  }
}
