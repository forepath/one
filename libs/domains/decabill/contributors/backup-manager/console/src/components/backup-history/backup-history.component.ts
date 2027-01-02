import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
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
  type FpcPageQuery,
  fpcServerPaging,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { BackupDetailsModalComponent } from '../../components/backup-details-modal/backup-details-modal.component';
import { BackupRestoreModalComponent } from '../../components/backup-restore-modal/backup-restore-modal.component';
import { STATUS_TONES } from '../../constants/backup-tones.constants';
import { backupReasonText } from '../../labels/backup-errors.labels';
import { statusLabels, contentsText } from '../../labels/backup-manager.labels';
import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import type { Backup } from '../../types/backup-manager.types';
import { formatBytes } from '../../utils/backup-format.utils';
import { isOpenStatus, isUsableBackup } from '../../utils/backup-status.utils';

/** Backups of one service (tab) or of all services (page): details, restore, cancel and delete. */
@Component({
  selector: 'decabill-backup-history',
  imports: [
    BackupDetailsModalComponent,
    BackupRestoreModalComponent,
    CustomerSelectDirective,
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
  private readonly facade = inject(BackupManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly locale = inject(LOCALE_ID);

  readonly adminMode = input(false);
  /** One service only (service tab). */
  readonly itemId = input<string | null>(null);
  /** Admin page: only this customer. */
  readonly userId = model('');
  readonly filtersOpen = signal(false);
  readonly restoreStarted = output<void>();

  readonly statuses = statusLabels();
  readonly t = {
    customer: $localize`:@@backup-manager-customer:Customer`,
    title: $localize`:@@backup-manager-navBackups:Backups`,
    search: $localize`:@@backup-manager-search:Search`,
    empty: $localize`:@@backup-manager-noBackups:No backups yet.`,
    colDate: $localize`:@@backup-manager-date:Date`,
    colService: $localize`:@@backup-manager-service:Service`,
    colPlan: $localize`:@@backup-manager-plan:Plan`,
    colContents: $localize`:@@backup-manager-contents:Contents`,
    colTarget: $localize`:@@backup-manager-target:Target`,
    colStatus: $localize`:@@backup-manager-status:Status`,
    colSize: $localize`:@@backup-manager-size:Size`,
    safety: $localize`:@@backup-manager-safety:Before a restore`,
    deleting: $localize`:@@backup-manager-deleting:Being deleted`,
    details: $localize`:@@backup-manager-details:Details`,
    restore: $localize`:@@backup-manager-restoreAction:Restore`,
    cancelRun: $localize`:@@backup-manager-cancelBackup:Cancel backup`,
    delete: $localize`:@@backup-manager-deleteBackup:Delete backup`,
    deleteText: $localize`:@@backup-manager-deleteBackupText:The backup and its data on the target are deleted. This cannot be undone.`,
    keepData: $localize`:@@backup-manager-keepData:Only remove the entry here and leave the data on the target`,
    deleted: $localize`:@@backup-manager-backupDeleted:The backup is being deleted.`,
    canceled: $localize`:@@backup-manager-backupCanceled:The backup was canceled.`,
  };

  private readonly page = toSignal(this.facade.value$('backups'), { initialValue: null });
  readonly rows = computed(() => this.page()?.items ?? []);
  readonly total = computed(() => this.page()?.total ?? 0);
  readonly loading = toSignal(this.facade.loading$('backups'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('backups'), { initialValue: null });
  readonly selected = signal<Backup | null>(null);
  readonly detailsOpen = signal(false);
  readonly restoreOpen = signal(false);
  readonly deleteOpen = signal(false);
  readonly deleteError = signal<string | null>(null);
  readonly keepData = signal(false);
  readonly busy = toSignal(this.facade.busy$('deleteBackup'), { initialValue: false });

  readonly paging = fpcServerPaging((query) => this.load(query), {
    filters: () => [this.itemId(), this.userId(), this.adminMode()],
  });

  readonly columns = signal<FpcTableColumn<Backup>[]>([]);

  constructor() {
    effect(() => {
      const single = !!this.itemId();

      untracked(() => this.columns.set(this.buildColumns(single)));
    });
    this.facade
      .changed$('cancelBackup')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.notify.success(this.t.canceled);
        this.reload();
      });
    this.facade
      .refused$('cancelBackup')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.notify.error(message));
    this.facade
      .changed$('deleteBackup')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.deleteOpen.set(false);
        this.notify.success(this.t.deleted);
        this.reload();
      });
    this.facade
      .refused$('deleteBackup')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.deleteError.set(message));
    inject(DestroyRef).onDestroy(() => this.facade.closeView('history'));
  }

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
        this.facade.change({ kind: 'cancelBackup', backupId: row.id, admin: this.adminMode() });
        break;
    }
  }

  confirmDelete(): void {
    const row = this.selected();

    if (!row) return;

    this.deleteError.set(null);
    this.facade.change({
      kind: 'deleteBackup',
      backupId: row.id,
      keepData: this.keepData(),
      admin: this.adminMode(),
    });
  }

  private load(query: FpcPageQuery): void {
    this.facade.load({
      kind: 'backups',
      query: {
        search: query.search,
        subscriptionItemId: this.itemId(),
        userId: this.userId(),
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      },
      admin: this.adminMode(),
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
        value: (row) => (row.bytesTotal === null ? '' : formatBytes(row.bytesTotal)),
        align: 'end',
        priority: 3,
      },
    ];
  }
}
