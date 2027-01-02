import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcPageQuery,
  fpcServerPaging,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { CLIPBOARD } from '@forepath/shared/frontend/util-contributor-ui';

import { DOMAIN_STATUSES } from '../../constants/domain-manager.constants';
import { copyDomainIdItem, DOMAIN_OPEN_LABEL, domainStatusLabel } from '../../labels/domain-manager.labels';
import { DomainManagerFacade } from '../../state/domain-manager/domain-manager.facade';
import type { DomainStatus, RegisteredDomain } from '../../types/domain-manager.types';
import { formatDomainDate } from '../../utils/domain-dates.utils';
import { domainRenewalText } from '../../utils/domain-details.utils';
import { domainStatusTone } from '../../utils/domain-tones.utils';
import { domainsPage } from '../../utils/domain-urls.utils';

/** Domains of the signed-in customer, or of all customers for administrators. */
@Component({
  selector: 'decabill-registered-domains-list',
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
  private readonly facade = inject(DomainManagerFacade);
  private readonly router = inject(Router);
  private readonly clipboard = inject(CLIPBOARD);

  readonly adminMode = input(false);
  /** Domains can be ordered (a plan is on offer). */
  readonly canOrder = input(false);
  readonly order = output<void>();

  readonly listLabel = $localize`:@@domain-manager-title:Domains`;
  readonly searchPlaceholder = $localize`:@@domain-manager-search:Search domain`;
  readonly orderLabel = $localize`:@@domain-manager-order:Order domain`;
  readonly ownAccountLabel = $localize`:@@domain-manager-ownAccount:Own account`;
  readonly statuses = DOMAIN_STATUSES;
  readonly statusLabel = domainStatusLabel;
  readonly statusTone = domainStatusTone;

  private readonly list = toSignal(this.facade.value$('domains'), { initialValue: null });
  readonly domains = computed(() => this.list()?.items ?? []);
  readonly total = computed(() => this.list()?.total ?? 0);
  readonly loading = toSignal(this.facade.loading$('domains'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('domains'), { initialValue: null });
  readonly filtersOpen = signal(false);
  readonly statusFilter = signal<DomainStatus | ''>('');
  readonly paging = fpcServerPaging((query) => this.load(query), { filters: () => this.statusFilter() });

  readonly columns = computed<FpcTableColumn<RegisteredDomain>[]>(() => [
    {
      id: 'name',
      label: $localize`:@@domain-manager-colDomain:Domain`,
      value: (row) => row.displayName,
      required: true,
    },
    ...(this.adminMode()
      ? [
          {
            id: 'customer',
            label: $localize`:@@domain-manager-colCustomer:Customer`,
            value: (row: RegisteredDomain) => row.ownerEmail ?? '-',
          },
        ]
      : []),
    {
      id: 'status',
      label: $localize`:@@domain-manager-colStatus:Status`,
      value: (row) => domainStatusLabel(row.status),
    },
    {
      id: 'expires',
      label: $localize`:@@domain-manager-colExpires:Runs until`,
      value: (row) => formatDomainDate(row.expiresAt),
    },
    {
      id: 'renews',
      label: $localize`:@@domain-manager-colRenews:Renewal`,
      value: domainRenewalText,
      priority: 1,
    },
    {
      id: 'registrar',
      label: $localize`:@@domain-manager-colRegistrar:Registrar`,
      value: (row) => row.registrar.name,
      priority: 2,
    },
  ]);

  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'open', label: DOMAIN_OPEN_LABEL, icon: 'box-arrow-up-right' },
    { id: 'copy', label: $localize`:@@domain-manager-copy:Copy domain`, icon: 'clipboard' },
    copyDomainIdItem(),
  ];

  reload(): void {
    this.paging.reload();
  }

  open(row: RegisteredDomain): void {
    void this.router.navigate([...domainsPage(this.adminMode()), row.id]);
  }

  onRowAction(row: RegisteredDomain, action: string): void {
    if (action === 'open') this.open(row);
    else if (action === 'copy') void this.clipboard.copy(row.name);
    else if (action === 'copy-id') void this.clipboard.copy(row.id);
  }

  private load(query: FpcPageQuery): void {
    this.facade.load({
      kind: 'domains',
      params: {
        search: query.search,
        status: this.statusFilter(),
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      },
      adminMode: this.adminMode(),
    });
  }
}
