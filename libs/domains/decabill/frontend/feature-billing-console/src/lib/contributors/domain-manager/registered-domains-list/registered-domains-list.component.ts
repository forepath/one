import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_OPEN, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcTableCellDirective,
  fpcCopyText,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Subscription } from 'rxjs';

import { dbServerPaging, type DbPageQuery } from '../../../shared/server-paging';
import { contributorPageLink } from '../../contributor-ui.registry';
import { DOMAINS_PAGE_ID } from '../domain-manager.constants';
import { domainErrorMessage } from '../domain-manager.errors';
import { DOMAIN_STATUSES, type DomainStatus, type RegisteredDomain } from '../domain-manager.types';
import { RegisteredDomainsService } from '../registered-domains.service';
import { domainStatusLabel, domainStatusTone } from '../registered-domains.util';

/** Domains of the signed-in customer, or of all customers for administrators. */
@Component({
  selector: 'framework-registered-domains-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './registered-domains-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class RegisteredDomainsListComponent {
  private readonly service = inject(RegisteredDomainsService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = input(false);
  /** Domains can be ordered (a plan is on offer). */
  readonly canOrder = input(false);
  readonly order = output<void>();

  readonly listLabel = $localize`:@@featureDomains-title:Domains`;
  readonly searchPlaceholder = $localize`:@@featureDomains-search:Search domain`;
  readonly orderLabel = $localize`:@@featureDomains-order:Order domain`;
  readonly ownAccountLabel = $localize`:@@featureDomains-ownAccount:Own account`;
  readonly statuses = DOMAIN_STATUSES;
  readonly statusLabel = domainStatusLabel;
  readonly statusTone = domainStatusTone;

  readonly domains = signal<RegisteredDomain[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly filtersOpen = signal(false);
  readonly statusFilter = signal<DomainStatus | ''>('');
  private request?: Subscription;
  readonly paging = dbServerPaging((query) => this.load(query), { filters: () => this.statusFilter() });

  readonly columns = computed<FpcTableColumn<RegisteredDomain>[]>(() => [
    {
      id: 'name',
      label: $localize`:@@featureDomains-colDomain:Domain`,
      value: (row) => row.displayName,
      required: true,
    },
    ...(this.adminMode()
      ? [
          {
            id: 'customer',
            label: $localize`:@@featureDomains-colCustomer:Customer`,
            value: (row: RegisteredDomain) => row.ownerEmail ?? '-',
          },
        ]
      : []),
    {
      id: 'status',
      label: $localize`:@@featureDomains-colStatus:Status`,
      value: (row) => domainStatusLabel(row.status),
    },
    {
      id: 'expires',
      label: $localize`:@@featureDomains-colExpires:Runs until`,
      value: (row) => formatBillingDate(row.expiresAt, '-'),
    },
    {
      id: 'renews',
      label: $localize`:@@featureDomains-colRenews:Renewal`,
      value: (row) =>
        row.renewsAt
          ? formatBillingDate(row.renewsAt)
          : row.expiresAt
            ? $localize`:@@featureDomains-notRenewed:Not renewed`
            : '-',
      priority: 1,
    },
    {
      id: 'registrar',
      label: $localize`:@@featureDomains-colRegistrar:Registrar`,
      value: (row) => row.registrar.name,
      priority: 2,
    },
  ]);

  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
    { id: 'copy', label: $localize`:@@featureDomains-copy:Copy domain`, icon: 'clipboard' },
    dbCopyIdItem(),
  ];

  reload(): void {
    this.paging.reload();
  }

  open(row: RegisteredDomain): void {
    void this.router.navigate([
      ...contributorPageLink(this.adminMode() ? 'admin' : 'customer', DOMAINS_PAGE_ID),
      row.id,
    ]);
  }

  onRowAction(row: RegisteredDomain, action: string): void {
    if (action === 'open') this.open(row);
    else if (action === 'copy') fpcCopyText(row.name);
    else if (action === 'copy-id') fpcCopyText(row.id);
  }

  private load(query: DbPageQuery): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.service
      .list(
        {
          search: query.search,
          status: this.statusFilter(),
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ items, total }) => {
          this.domains.set(items);
          this.total.set(total);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(domainErrorMessage(error));
        },
      });
  }
}
