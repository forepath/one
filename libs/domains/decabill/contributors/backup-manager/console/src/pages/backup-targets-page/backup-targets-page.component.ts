import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  LOCALE_ID,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { map, merge } from 'rxjs';

import { BackupTargetModalComponent } from '../../components/backup-target-modal/backup-target-modal.component';
import { BackupTargetTestModalComponent } from '../../components/backup-target-test-modal/backup-target-test-modal.component';
import { BACKUPS_ADMIN_ROUTE_DATA_KEY } from '../../constants/backup-manager.constants';
import { backupReasonText } from '../../labels/backup-errors.labels';
import { targetTypeText } from '../../labels/backup-manager.labels';
import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import type { BackupTarget } from '../../types/backup-manager.types';
import { targetAddress } from '../../utils/backup-target-address.utils';

/** Where backups are stored: customers manage their own targets, admins those of a customer on their behalf. */
@Component({
  selector: 'decabill-backup-targets-page',
  imports: [
    BackupTargetModalComponent,
    BackupTargetTestModalComponent,
    CustomerSelectDirective,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    RouterLink,
  ],
  templateUrl: './backup-targets-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupTargetsPageComponent implements OnInit {
  private readonly facade = inject(BackupManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly locale = inject(LOCALE_ID);

  readonly adminMode = inject(ActivatedRoute).snapshot.data?.[BACKUPS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly t = {
    title: $localize`:@@backup-manager-navTargets:Backup targets`,
    backToDashboard: $localize`:@@backup-manager-backToDashboard:Back to dashboard`,
    search: $localize`:@@backup-manager-search:Search`,
    empty: $localize`:@@backup-manager-noTargets:No backup targets yet. Backups start once there is one.`,
    customer: $localize`:@@backup-manager-customer:Customer`,
    colName: $localize`:@@backup-manager-name:Name`,
    colType: $localize`:@@backup-manager-type:Type`,
    colAddress: $localize`:@@backup-manager-address:Address`,
    colStatus: $localize`:@@backup-manager-connection:Connection`,
    colPlans: $localize`:@@backup-manager-plans:Plans`,
    colBackups: $localize`:@@backup-manager-navBackups:Backups`,
    default: $localize`:@@backup-manager-default:Default`,
    unverified: $localize`:@@backup-manager-targetUnverified:Not tested yet`,
    verified: $localize`:@@backup-manager-targetVerified:Works`,
    failed: $localize`:@@backup-manager-statusFailed:Failed`,
    create: $localize`:@@backup-manager-createTarget:Add backup target`,
    edit: $localize`:@@backup-manager-edit:Edit`,
    test: $localize`:@@backup-manager-testTarget:Test connection`,
    makeDefault: $localize`:@@backup-manager-makeDefault:Use as default`,
    delete: $localize`:@@backup-manager-deleteTarget:Delete target`,
    deleteText: $localize`:@@backup-manager-deleteTargetText:The target and the list of its backups are removed here, so they can no longer be restored from the console. The data on the target itself stays.`,
    deleted: $localize`:@@backup-manager-targetDeleted:The backup target was deleted.`,
    defaultSet: $localize`:@@backup-manager-defaultSet:The default target was changed.`,
  };

  private readonly targets = toSignal(this.facade.value$('targets'), { initialValue: null });
  readonly rows = computed(() => this.targets() ?? []);
  readonly loading = toSignal(this.facade.loading$('targets'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('targets'), { initialValue: null });
  readonly searchQuery = signal('');
  readonly userId = signal('');
  readonly filtersOpen = signal(false);
  readonly selected = signal<BackupTarget | null>(null);
  readonly formOpen = signal(false);
  readonly deleteOpen = signal(false);
  readonly testedTarget = signal<BackupTarget | null>(null);
  readonly testOpen = signal(false);

  readonly columns: FpcTableColumn<BackupTarget>[] = [
    { id: 'name', label: this.t.colName, value: (row) => row.name, required: true },
    { id: 'type', label: this.t.colType, value: targetTypeText },
    { id: 'address', label: this.t.colAddress, value: (row) => targetAddress(row), priority: 2, mono: true },
    {
      id: 'status',
      label: this.t.colStatus,
      type: 'state',
      value: (row) => this.t[row.status],
      state: (row) => ({
        label:
          row.status === 'failed'
            ? `${this.t.failed}: ${backupReasonText(row.lastError)}`
            : row.status === 'verified' && row.lastVerifiedAt
              ? `${this.t.verified} (${formatDate(row.lastVerifiedAt, 'short', this.locale)})`
              : this.t[row.status],
        tone: row.status === 'failed' ? 'danger' : row.status === 'verified' ? 'success' : 'neutral',
      }),
    },
    { id: 'plans', label: this.t.colPlans, value: (row) => row.planCount, align: 'end', priority: 3 },
    { id: 'backups', label: this.t.colBackups, value: (row) => row.backupCount, align: 'end', priority: 3 },
  ];

  constructor() {
    merge(
      this.facade.changed$('setDefaultTarget').pipe(map(() => this.t.defaultSet)),
      this.facade.changed$('deleteTarget').pipe(map(() => this.t.deleted)),
    )
      .pipe(takeUntilDestroyed())
      .subscribe((message) => {
        this.notify.success(message);
        this.reload();
      });
    this.facade
      .refused$('setDefaultTarget', 'deleteTarget')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.notify.error(message));
    inject(DestroyRef).onDestroy(() => this.facade.closeView('targets'));
  }

  readonly rowMenu = (row: BackupTarget): FpcMenuItem[] => [
    { id: 'edit', label: this.t.edit, icon: 'pencil' },
    { id: 'test', label: this.t.test, icon: 'plug' },
    { id: 'default', label: this.t.makeDefault, icon: 'star', disabled: row.isDefault },
    { id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true },
  ];

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.facade.load({ kind: 'targets', userId: this.userId(), admin: this.adminMode });
  }

  filterCustomer(userId: string): void {
    this.userId.set(userId);
    this.reload();
  }

  openForm(target: BackupTarget | null): void {
    this.selected.set(target);
    this.formOpen.set(true);
  }

  onRowAction(row: BackupTarget, action: string): void {
    switch (action) {
      case 'edit':
        this.openForm(row);
        break;
      case 'test':
        this.openTest(row);
        break;
      case 'default':
        this.facade.change({ kind: 'setDefaultTarget', targetId: row.id, admin: this.adminMode });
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

    if (row) this.facade.change({ kind: 'deleteTarget', targetId: row.id, admin: this.adminMode });
  }

  /** Also right after a target was saved: a new or changed one is worth a test. */
  openTest(row: BackupTarget): void {
    this.testedTarget.set(row);
    this.testOpen.set(true);
  }
}
