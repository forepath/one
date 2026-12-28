import { formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, LOCALE_ID, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { type Subscription, timer } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { dbServerPaging, type DbPageQuery } from '../../../shared/server-paging';
import { BackupDetailsModalComponent } from '../backup-details-modal/backup-details-modal.component';
import { BACKUPS_POLL_MS } from '../backup-manager.constants';
import {
  STATUS_TONES,
  backupErrorMessage,
  backupReasonText,
  isOpenStatus,
  scopeLabels,
  statusLabels,
} from '../backup-manager.labels';
import { BackupManagerService } from '../backup-manager.service';
import type { BackupRestore } from '../backup-manager.types';

/** Restores to one service (tab) or to all services (page). */
@Component({
  selector: 'framework-backup-restores',
  standalone: true,
  imports: [
    BackupDetailsModalComponent,
    BillingAdminUserSelectComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
  ],
  templateUrl: './backup-restores.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupRestoresComponent {
  private readonly service = inject(BackupManagerService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = input(false);
  readonly itemId = input<string | null>(null);
  /** Admin page: only this customer. */
  readonly userId = model('');
  readonly filtersOpen = signal(false);

  readonly statuses = statusLabels();
  readonly scopes = scopeLabels();
  readonly t = {
    customer: $localize`:@@featureBackups-customer:Customer`,
    title: $localize`:@@featureBackups-restores:Restores`,
    empty: $localize`:@@featureBackups-noRestores:No restores yet.`,
    colDate: $localize`:@@featureBackups-date:Date`,
    colService: $localize`:@@featureBackups-restoredTo:Restored to`,
    colSource: $localize`:@@featureBackups-sourceService:Backup of`,
    colContents: $localize`:@@featureBackups-contents:Contents`,
    colStatus: $localize`:@@featureBackups-status:Status`,
    details: $localize`:@@featureBackups-details:Details`,
    cancel: $localize`:@@featureBackups-cancelRestore:Cancel restore`,
    canceled: $localize`:@@featureBackups-restoreCanceled:The restore was canceled.`,
  };

  readonly rows = signal<BackupRestore[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly selected = signal<BackupRestore | null>(null);
  readonly detailsOpen = signal(false);
  private request: Subscription | null = null;

  readonly paging = dbServerPaging((query) => this.load(query), {
    filters: () => [this.itemId(), this.userId(), this.adminMode()],
  });

  readonly columns: FpcTableColumn<BackupRestore>[] = [
    {
      id: 'date',
      label: this.t.colDate,
      value: (row) => formatDate(row.queuedAt, 'medium', this.locale),
      required: true,
    },
    { id: 'service', label: this.t.colService, value: (row) => row.serviceName },
    { id: 'source', label: this.t.colSource, value: (row) => row.sourceServiceName ?? '', priority: 2 },
    { id: 'contents', label: this.t.colContents, value: (row) => this.scopes[row.selection.scope] },
    {
      id: 'status',
      label: this.t.colStatus,
      type: 'state',
      value: (row) => this.statuses[row.status],
      state: (row) => ({
        label:
          row.status === 'failed'
            ? `${this.statuses.failed}: ${backupReasonText(row.error)}`
            : this.statuses[row.status],
        tone: STATUS_TONES[row.status],
        ...(isOpenStatus(row.status) ? { icon: 'hourglass-split' } : {}),
      }),
    },
  ];

  readonly rowMenu = (row: BackupRestore): FpcMenuItem[] => [
    { id: 'details', label: this.t.details, icon: 'info-circle' },
    ...(row.status === 'waiting' || row.status === 'queued'
      ? [{ id: 'cancel', label: this.t.cancel, icon: 'x-circle', dividerBefore: true }]
      : []),
  ];

  reload(): void {
    this.paging.reload();
  }

  onRowAction(row: BackupRestore, action: string): void {
    this.selected.set(row);

    if (action === 'details') {
      this.detailsOpen.set(true);

      return;
    }

    this.service
      .cancelRestore(row.id, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.notify.success(this.t.canceled);
          this.reload();
        },
        error: (error: unknown) => this.notify.error(backupErrorMessage(error)),
      });
  }

  private load(query: DbPageQuery): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.service
      .restores(
        {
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

          if (page.items.some((row) => isOpenStatus(row.status))) {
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
}
