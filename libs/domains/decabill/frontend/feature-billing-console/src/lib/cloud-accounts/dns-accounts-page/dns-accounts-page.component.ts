import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  CustomerDnsAccountsService,
  type CustomerDnsAccount,
  type CustomerDnsAccountOptions,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { DB_DL_DELETE } from '@forepath/decabill/frontend/ui-texts';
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
  type FpcMenuItem,
} from '@forepath/shared/frontend/ui-components';
import { type Observable, type Subscription } from 'rxjs';

import { type DbPageQuery, dbServerPaging } from '../../shared/server-paging';
import { CloudAccountsNavComponent } from '../cloud-accounts-nav/cloud-accounts-nav.component';
import {
  cloudAccountStatusLabel,
  cloudAccountStatusTone,
  customerAccountAvailabilityLabel,
  customerAccountAvailabilityTone,
} from '../cloud-accounts.util';
import { DnsAccountModalComponent } from '../dns-account-modal/dns-account-modal.component';
import {
  dnsAccountColumns,
  dnsAccountRowMenu,
  dnsAccountsErrorMessage,
  notifyDnsAccountActive,
  notifyDnsAccountVerified,
} from '../dns-accounts.util';

/**
 * Cloud accounts → DNS: own accounts of the signed-in customer at DNS providers. Domains of the Domains page can be
 * kept in them instead of the operator's DNS where the plan allows it.
 */
@Component({
  selector: 'framework-dns-accounts-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CloudAccountsNavComponent,
    DnsAccountModalComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './dns-accounts-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DnsAccountsPageComponent implements OnInit {
  private readonly service = inject(CustomerDnsAccountsService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureCloudAccounts-title:Cloud accounts`;
  readonly listLabel = $localize`:@@featureDnsAccounts-title:DNS accounts`;
  readonly searchPlaceholder = $localize`:@@featureCloudAccounts-search:Search name or provider`;
  readonly createLabel = $localize`:@@featureDnsAccounts-createTitle:Add DNS account`;
  readonly deleteTitle = $localize`:@@featureDnsAccounts-deleteTitle:Delete DNS account`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly availabilityLabel = customerAccountAvailabilityLabel;
  readonly availabilityTone = customerAccountAvailabilityTone;

  readonly columns = dnsAccountColumns();
  readonly rowMenu = (row: CustomerDnsAccount): FpcMenuItem[] => dnsAccountRowMenu(row, { manage: true });
  readonly statusTone = cloudAccountStatusTone;
  readonly statusLabel = cloudAccountStatusLabel;

  readonly accounts = signal<CustomerDnsAccount[]>([]);
  readonly total = signal(0);
  readonly loaded = signal(false);
  /** The customer has no DNS account at all (not merely none matching the search). */
  readonly noAccountsYet = computed(() => this.loaded() && this.total() === 0 && !this.paging.search().trim());
  readonly options = signal<CustomerDnsAccountOptions | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  private listRequest?: Subscription;
  readonly paging = dbServerPaging((query) => this.loadPage(query), { url: '' });

  readonly modalOpen = signal(false);
  readonly editing = signal<CustomerDnsAccount | null>(null);
  readonly deleteOpen = signal(false);
  readonly deleting = signal<CustomerDnsAccount | null>(null);

  ngOnInit(): void {
    this.service
      .options()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => this.options.set(options),
        error: (error: unknown) => this.error.set(dnsAccountsErrorMessage(error)),
      });
  }

  reload(): void {
    this.paging.reload();
  }

  deleteMessage(): string {
    const name = this.deleting()?.name ?? '';

    return $localize`:@@featureDnsAccounts-deleteMessage:Delete the DNS account ${name}:name:? Accounts with connected domains cannot be deleted. Nothing is changed at the provider.`;
  }

  openCreate(): void {
    this.editing.set(null);
    this.modalOpen.set(true);
  }

  openDetail(row: CustomerDnsAccount): void {
    void this.router.navigate(['/cloud-accounts', 'dns', row.id]);
  }

  onRowAction(row: CustomerDnsAccount, action: string): void {
    switch (action) {
      case 'open':
        this.openDetail(row);
        break;
      case 'edit':
        this.editing.set(row);
        this.modalOpen.set(true);
        break;
      case 'verify':
        this.run(this.service.verify(row.id), (updated) => notifyDnsAccountVerified(this.notify, updated));
        break;
      case 'activate':
      case 'deactivate':
        this.run(this.service.update(row.id, { isActive: action === 'activate' }), () =>
          notifyDnsAccountActive(this.notify, action === 'activate'),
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

    if (!row) return;

    this.run(this.service.delete(row.id), () => {
      this.deleteOpen.set(false);
      this.notify.success($localize`:@@featureDnsAccounts-deleted:DNS account deleted.`);
    });
  }

  private loadPage(query: DbPageQuery): void {
    this.listRequest?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.listRequest = this.service
      .list({ search: query.search, limit: query.pageSize, offset: (query.page - 1) * query.pageSize })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.accounts.set(list.items);
          this.loaded.set(true);
          this.total.set(list.total);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(dnsAccountsErrorMessage(error));
        },
      });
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
        this.notify.error(dnsAccountsErrorMessage(error));
      },
    });
  }
}
