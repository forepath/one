import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { DNS_ACCESS_LABELS, DNS_DOMAIN_TAB_LABELS, DNS_OPEN_LABEL } from '../../labels/dns-manager.labels';
import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import type { DnsDomainDetail, DnsDomainService } from '../../types/dns-domains.types';
import { dnsServiceLink } from '../../utils/dns-domains.utils';
import { DnsAssignDomainDialogComponent } from '../dns-assign-domain-dialog/dns-assign-domain-dialog.component';

/** Services that use a domain: open one, assign the domain to another one or take it off a service. */
@Component({
  selector: 'decabill-dns-domain-services',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DnsAssignDomainDialogComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './dns-domain-services.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DnsDomainServicesComponent {
  private readonly facade = inject(DnsManagerFacade);
  private readonly router = inject(Router);
  private readonly notify = inject(NOTIFY);

  readonly domain = input.required<DnsDomainDetail>();
  readonly adminMode = input(false);
  readonly loading = input(false);
  /** The domain has to be loaded again. */
  readonly refreshRequested = output<void>();

  readonly servicesLabel = DNS_DOMAIN_TAB_LABELS.services;
  readonly assignLabel = $localize`:@@dns-manager-assignService:Assign to a service`;
  readonly unassignLabel = $localize`:@@dns-manager-unassignService:Remove from service`;
  readonly suspendedLabel = $localize`:@@dns-manager-suspended:Suspended`;
  readonly busy = toSignal(this.facade.busy$('domains'), { initialValue: false });

  readonly columns: FpcTableColumn<DnsDomainService>[] = [
    {
      id: 'service',
      label: $localize`:@@dns-manager-colService:Service`,
      value: (row) => row.name,
      required: true,
    },
    {
      id: 'subscription',
      label: $localize`:@@dns-manager-colSubscription:Subscription`,
      value: (row) => row.subscriptionNumber ?? '-',
      mono: true,
    },
    {
      id: 'access',
      label: $localize`:@@dns-manager-colAccess:Customer access`,
      value: (row) => DNS_ACCESS_LABELS[row.access],
      priority: 1,
    },
  ];

  readonly assignOpen = signal(false);
  readonly unassignOpen = signal(false);
  readonly unassigning = signal<DnsDomainService | null>(null);
  readonly unassignMessage = computed(() => {
    const service = this.unassigning()?.name ?? '';
    const domain = this.domain().name;

    return $localize`:@@dns-manager-unassignMessage:Remove ${domain}:domain: from ${service}:service:? The domain and its records stay.`;
  });

  constructor() {
    this.facade
      .changed$('assignDomain')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.assignOpen.set(false);
        this.notify.success($localize`:@@dns-manager-domainAssigned:Domain assigned to this service.`);
        this.refreshRequested.emit();
      });
    this.facade
      .changed$('unassignDomain')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.unassignOpen.set(false);
        this.notify.success($localize`:@@dns-manager-domainUnassigned:Domain removed from the service.`);
        this.refreshRequested.emit();
      });
  }

  readonly rowId = (row: DnsDomainService): string => row.grantId;
  readonly rowMenu = (row: DnsDomainService): FpcMenuItem[] => [
    ...(row.itemId ? [{ id: 'open', label: DNS_OPEN_LABEL, icon: 'box-arrow-up-right' }] : []),
    ...(row.removable
      ? [{ id: 'unassign', label: this.unassignLabel, icon: 'x-circle', danger: true, dividerBefore: true }]
      : []),
  ];

  open({ subscriptionId, itemId }: DnsDomainService): void {
    if (itemId) void this.router.navigate(dnsServiceLink({ subscriptionId, itemId }, this.adminMode()));
  }

  onRowAction(row: DnsDomainService, action: string): void {
    if (action === 'open') {
      this.open(row);
    } else if (action === 'unassign') {
      this.unassigning.set(row);
      this.unassignOpen.set(true);
    }
  }

  confirmUnassign(): void {
    const grantId = this.unassigning()?.grantId;

    if (grantId && !this.busy()) {
      this.facade.change({
        kind: 'unassignDomain',
        domainId: this.domain().id,
        grantId,
        adminMode: this.adminMode(),
      });
    }
  }
}
