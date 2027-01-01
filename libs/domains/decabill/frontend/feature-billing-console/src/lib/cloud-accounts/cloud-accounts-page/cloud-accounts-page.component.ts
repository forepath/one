import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  CustomerCloudAccountsService,
  type CustomerCloudAccount,
  type CustomerCloudAccountOptions,
  type ServiceKind,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { DB_DL_DELETE, DB_DL_EDIT, DB_DL_OPEN, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcBadgeTone,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { type Observable, type Subscription } from 'rxjs';

import { type DbPageQuery, dbServerPaging } from '../../shared/server-paging';
import { CloudAccountModalComponent } from '../cloud-account-modal/cloud-account-modal.component';
import { CloudAccountsNavComponent } from '../cloud-accounts-nav/cloud-accounts-nav.component';
import {
  cloudAccountOptionsOfKind,
  cloudAccountsErrorMessage,
  cloudAccountStatusLabel,
  cloudAccountStatusTone,
  customerAccountAvailabilityLabel,
  customerAccountAvailabilityMenu,
  customerAccountAvailabilityTone,
} from '../cloud-accounts.util';

export const CLOUD_ACCOUNT_VERIFY_LABEL = $localize`:@@featureCloudAccounts-verify:Verify`;

/** Row actions of a cloud account (customer list and admin profile tab share them; admins cannot edit or delete). */
export function cloudAccountRowMenu(account: CustomerCloudAccount, options: { manage: boolean }): FpcMenuItem[] {
  const menu: FpcMenuItem[] = [];

  if (options.manage) {
    menu.push(
      { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
      { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    );
  }

  menu.push(
    { id: 'verify', label: CLOUD_ACCOUNT_VERIFY_LABEL, icon: 'shield-check' },
    ...customerAccountAvailabilityMenu(account, options),
    dbCopyIdItem(),
  );

  if (options.manage && !account.lockedAt) {
    menu.push({ id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true });
  }

  return menu;
}

/** Table columns of cloud accounts. */
export function cloudAccountColumns(): FpcTableColumn<CustomerCloudAccount>[] {
  return [
    { id: 'name', label: $localize`:@@featureCloudAccounts-colName:Name`, value: (row) => row.name, required: true },
    {
      id: 'provider',
      label: $localize`:@@featureCloudAccounts-colProvider:Provider`,
      value: (row) => row.providerName,
    },
    {
      id: 'status',
      label: $localize`:@@featureCloudAccounts-colStatus:Status`,
      value: (row) => cloudAccountStatusLabel(row.status),
    },
    {
      id: 'serviceTypes',
      label: $localize`:@@featureCloudAccounts-colServiceTypes:Service types`,
      value: (row) => row.serviceTypes.map((type) => type.name).join(', '),
      priority: 1,
    },
    {
      id: 'services',
      label: $localize`:@@featureCloudAccounts-colServices:Services`,
      value: (row) => row.activeServicesCount,
      align: 'end',
      priority: 1,
    },
  ];
}

/**
 * Cloud accounts of the signed-in customer: own provider accounts (e.g. Hetzner Cloud projects) that services of plans
 * allowing it run in, and own accounts at domain registrars (route data `kind: 'domain'`). Credentials are write-only; every account is verified at the provider when saved.
 */
@Component({
  selector: 'framework-cloud-accounts-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CloudAccountModalComponent,
    CloudAccountsNavComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './cloud-accounts-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class CloudAccountsPageComponent implements OnInit {
  private readonly service = inject(CustomerCloudAccountsService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  /** Registrar accounts have their own section, with the same list and dialogs. */
  readonly kind: ServiceKind = inject(ActivatedRoute).snapshot.data['kind'] === 'domain' ? 'domain' : 'server';
  readonly isDomain = this.kind === 'domain';

  readonly pageTitle = $localize`:@@featureCloudAccounts-title:Cloud accounts`;
  readonly listLabel = this.isDomain
    ? $localize`:@@featureDomainAccounts-title:Domain accounts`
    : $localize`:@@featureCloudAccounts-title:Cloud accounts`;
  readonly searchPlaceholder = $localize`:@@featureCloudAccounts-search:Search name or provider`;
  readonly createLabel = this.isDomain
    ? $localize`:@@featureDomainAccounts-createTitle:Add domain account`
    : $localize`:@@featureCloudAccounts-createTitle:Add cloud account`;
  readonly deleteTitle = this.isDomain
    ? $localize`:@@featureDomainAccounts-deleteTitle:Delete domain account`
    : $localize`:@@featureCloudAccounts-deleteTitle:Delete cloud account`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly availabilityLabel = customerAccountAvailabilityLabel;
  readonly availabilityTone = customerAccountAvailabilityTone;

  readonly columns = cloudAccountColumns();
  readonly rowMenu = (row: CustomerCloudAccount): FpcMenuItem[] => cloudAccountRowMenu(row, { manage: true });

  readonly accounts = signal<CustomerCloudAccount[]>([]);
  readonly total = signal(0);
  /** First page loaded (the "no account yet" notice never flashes before it). */
  readonly loaded = signal(false);
  /** The customer has no cloud account at all (not merely none matching the search). */
  readonly noAccountsYet = computed(() => this.loaded() && this.total() === 0 && !this.paging.search().trim());
  readonly options = signal<CustomerCloudAccountOptions | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  private listRequest?: Subscription;
  /** Server paging (search, page, page size; URL synced like the other lists). */
  readonly paging = dbServerPaging((query) => this.loadPage(query), { url: '' });

  readonly modalOpen = signal(false);
  readonly editing = signal<CustomerCloudAccount | null>(null);
  readonly deleteOpen = signal(false);
  readonly deleting = signal<CustomerCloudAccount | null>(null);

  ngOnInit(): void {
    this.service
      .options()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => this.options.set(cloudAccountOptionsOfKind(options, this.kind)),
        error: (error: unknown) => this.error.set(cloudAccountsErrorMessage(error)),
      });
  }

  /** Reloads the current page (after a mutation or the table's refresh). */
  reload(): void {
    this.paging.reload();
  }

  private loadPage(query: DbPageQuery): void {
    this.listRequest?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.listRequest = this.service
      .list({ search: query.search, kind: this.kind, limit: query.pageSize, offset: (query.page - 1) * query.pageSize })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.accounts.set(list.items);
          this.total.set(list.total);
          this.loaded.set(true);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(cloudAccountsErrorMessage(error));
        },
      });
  }

  statusTone(row: CustomerCloudAccount): FpcBadgeTone {
    return cloudAccountStatusTone(row.status);
  }

  statusLabel(row: CustomerCloudAccount): string {
    return cloudAccountStatusLabel(row.status);
  }

  deleteMessage(): string {
    const name = this.deleting()?.name ?? '';

    return $localize`:@@featureCloudAccounts-deleteMessage:Delete the cloud account ${name}:name:? Accounts with running services cannot be deleted.`;
  }

  openCreate(): void {
    this.editing.set(null);
    this.modalOpen.set(true);
  }

  openDetail(row: CustomerCloudAccount): void {
    void this.router.navigate(['/cloud-accounts', row.id]);
  }

  onRowAction(row: CustomerCloudAccount, action: string): void {
    switch (action) {
      case 'open':
        this.openDetail(row);
        break;
      case 'edit':
        this.editing.set(row);
        this.modalOpen.set(true);
        break;
      case 'verify':
        this.run(this.service.verify(row.id), (updated) => this.notifyVerified(updated));
        break;
      case 'activate':
      case 'deactivate':
        this.run(this.service.update(row.id, { isActive: action === 'activate' }), () =>
          this.notify.success(
            action === 'activate'
              ? $localize`:@@featureCloudAccounts-activated:Cloud account activated.`
              : $localize`:@@featureCloudAccounts-deactivated:Cloud account deactivated.`,
          ),
        );
        break;
      case 'delete':
        this.deleting.set(row);
        this.deleteOpen.set(true);
        break;
      case 'copy-id':
        fpcCopyText(row.id);
        break;
    }
  }

  confirmDelete(): void {
    const row = this.deleting();

    if (!row || this.busy()) return;

    this.busy.set(true);
    this.service
      .delete(row.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.deleteOpen.set(false);
          this.notify.success($localize`:@@featureCloudAccounts-deleted:Cloud account deleted.`);
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          // The dialog closed itself: e.g. 409 (running services) as a toast.
          this.notify.error(cloudAccountsErrorMessage(error));
        },
      });
  }

  private notifyVerified(account: CustomerCloudAccount): void {
    notifyCloudAccountVerified(this.notify, account);
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    if (this.busy()) return;

    this.busy.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busy.set(false);
        done(result);
        this.reload();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.notify.error(cloudAccountsErrorMessage(error));
      },
    });
  }
}

/** Toast of a verification result. */
export function notifyCloudAccountVerified(notify: NotifyService, account: CustomerCloudAccount): void {
  const status = cloudAccountStatusLabel(account.status);

  notify.result({
    tone: account.status === 'valid' ? 'success' : account.status === 'invalid' ? 'danger' : 'warning',
    message: $localize`:@@featureCloudAccounts-verified:Cloud account checked: ${status}:status:.`,
  });
}
