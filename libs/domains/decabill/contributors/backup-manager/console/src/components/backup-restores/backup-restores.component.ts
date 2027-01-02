import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  LOCALE_ID,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  type FpcMenuItem,
  type FpcPageQuery,
  fpcServerPaging,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { BackupDetailsModalComponent } from '../../components/backup-details-modal/backup-details-modal.component';
import { STATUS_TONES } from '../../constants/backup-tones.constants';
import { backupReasonText } from '../../labels/backup-errors.labels';
import { statusLabels, scopeLabels } from '../../labels/backup-manager.labels';
import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import type { BackupRestore } from '../../types/backup-manager.types';
import { isOpenStatus } from '../../utils/backup-status.utils';

/** Restores to one service (tab) or to all services (page). */
@Component({
  selector: 'decabill-backup-restores',
  imports: [
    BackupDetailsModalComponent,
    CustomerSelectDirective,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
  ],
  templateUrl: './backup-restores.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupRestoresComponent {
  private readonly facade = inject(BackupManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly locale = inject(LOCALE_ID);

  readonly adminMode = input(false);
  readonly itemId = input<string | null>(null);
  /** Admin page: only this customer. */
  readonly userId = model('');
  readonly filtersOpen = signal(false);

  readonly statuses = statusLabels();
  readonly scopes = scopeLabels();
  readonly t = {
    customer: $localize`:@@backup-manager-customer:Customer`,
    title: $localize`:@@backup-manager-restores:Restores`,
    empty: $localize`:@@backup-manager-noRestores:No restores yet.`,
    colDate: $localize`:@@backup-manager-date:Date`,
    colService: $localize`:@@backup-manager-restoredTo:Restored to`,
    colSource: $localize`:@@backup-manager-sourceService:Backup of`,
    colContents: $localize`:@@backup-manager-contents:Contents`,
    colStatus: $localize`:@@backup-manager-status:Status`,
    details: $localize`:@@backup-manager-details:Details`,
    cancel: $localize`:@@backup-manager-cancelRestore:Cancel restore`,
    canceled: $localize`:@@backup-manager-restoreCanceled:The restore was canceled.`,
  };

  private readonly page = toSignal(this.facade.value$('restores'), { initialValue: null });
  readonly rows = computed(() => this.page()?.items ?? []);
  readonly total = computed(() => this.page()?.total ?? 0);
  readonly loading = toSignal(this.facade.loading$('restores'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('restores'), { initialValue: null });
  readonly selected = signal<BackupRestore | null>(null);
  readonly detailsOpen = signal(false);

  readonly paging = fpcServerPaging((query) => this.load(query), {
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

  constructor() {
    this.facade
      .changed$('cancelRestore')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.notify.success(this.t.canceled);
        this.reload();
      });
    this.facade
      .refused$('cancelRestore')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.notify.error(message));
    inject(DestroyRef).onDestroy(() => this.facade.closeView('restores'));
  }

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

    this.facade.change({ kind: 'cancelRestore', restoreId: row.id, admin: this.adminMode() });
  }

  private load(query: FpcPageQuery): void {
    this.facade.load({
      kind: 'restores',
      query: {
        subscriptionItemId: this.itemId(),
        userId: this.userId(),
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      },
      admin: this.adminMode(),
    });
  }
}
