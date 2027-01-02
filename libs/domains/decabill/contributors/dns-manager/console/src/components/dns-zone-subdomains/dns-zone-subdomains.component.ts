import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { DNS_ACCESS_LABELS, DNS_DOMAIN_TAB_LABELS } from '../../labels/dns-manager.labels';
import type { DnsAdminSubdomain } from '../../types/dns-domains.types';
import { formatDnsDate } from '../../utils/dns-dates.utils';
import { dnsServiceLink } from '../../utils/dns-domains.utils';

/** Subdomains of a shared zone that services use. Only admins see them. */
@Component({
  selector: 'decabill-dns-zone-subdomains',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcDataTableComponent, FpcEmptyStateComponent],
  templateUrl: './dns-zone-subdomains.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DnsZoneSubdomainsComponent {
  private readonly router = inject(Router);

  readonly subdomains = input.required<DnsAdminSubdomain[]>();
  readonly loading = input(false);
  readonly refreshRequested = output<void>();

  readonly subdomainsLabel = DNS_DOMAIN_TAB_LABELS.subdomains;
  readonly columns: FpcTableColumn<DnsAdminSubdomain>[] = [
    {
      id: 'name',
      label: $localize`:@@dns-manager-subdomain:Subdomain`,
      value: (row) => row.name,
      required: true,
    },
    {
      id: 'customer',
      label: $localize`:@@dns-manager-colCustomer:Customer`,
      value: (row) => row.customerEmail ?? '-',
    },
    { id: 'service', label: $localize`:@@dns-manager-colService:Service`, value: (row) => row.serviceName },
    {
      id: 'access',
      label: $localize`:@@dns-manager-colAccess:Customer access`,
      value: (row) => DNS_ACCESS_LABELS[row.access],
      priority: 1,
    },
    {
      id: 'created',
      label: $localize`:@@dns-manager-colAdded:Added`,
      value: (row) => formatDnsDate(row.createdAt),
      priority: 2,
    },
  ];
  readonly rowId = (row: DnsAdminSubdomain): string => row.grantId;

  open({ subscriptionId, itemId }: DnsAdminSubdomain): void {
    if (itemId) void this.router.navigate(dnsServiceLink({ subscriptionId, itemId }, true));
  }
}
