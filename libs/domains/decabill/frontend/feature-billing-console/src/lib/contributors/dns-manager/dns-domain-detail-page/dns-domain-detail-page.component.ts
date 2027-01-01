import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AdminDnsZonesService, type DnsGrantAccess } from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_OPEN } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { distinctUntilChanged, filter, map, type Observable, type Subscription } from 'rxjs';

import { DnsDomainsService } from '../dns-domains.service';
import type {
  DnsAdminSubdomain,
  DnsAdminZone,
  DnsAssignableService,
  DnsDomainDetail,
  DnsDomainService,
} from '../dns-domains.types';
import {
  dnsDomainDetailItems,
  dnsDomainHostingLabel,
  dnsDomainReadOnlyMessage,
  dnsDomainRemovalMessage,
  dnsDomainRemoveLabel,
  dnsDomainRemoveMessage,
  dnsDomainStatusLabel,
  dnsDomainStatusTone,
  dnsDomainTypeLabel,
  dnsNameserversMessage,
  dnsSubdomainOfLabel,
  notifyDnsDomainVerified,
} from '../dns-domains.util';
import { DNS_DOMAINS_ADMIN_ROUTE_DATA_KEY } from '../dns-manager.constants';
import { dnsErrorMessage } from '../dns-manager.errors';
import { DnsManagerService } from '../dns-manager.service';
import { DnsRecordsTableComponent } from '../dns-records-table/dns-records-table.component';
import type { DnsRecordSource } from '../dns-records-table/dns-records.util';

export type DnsDomainTab = 'records' | 'services' | 'subdomains';

function isAdminZone(domain: DnsDomainDetail | null): domain is DnsAdminZone {
  return !!domain && 'kind' in domain;
}

/**
 * One domain: records and the services it is assigned to. Customers open own domains and the subdomains of their
 * services (records of subdomains are read and written through the service); admins open any zone, for platform zones
 * the subdomains in use instead of records (those are managed at the provider).
 */
@Component({
  selector: 'framework-dns-domain-detail-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    DnsRecordsTableComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './dns-domain-detail-page.component.html',
  styleUrl: './dns-domain-detail-page.component.scss',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DnsDomainDetailPageComponent {
  private readonly service = inject(DnsDomainsService);
  private readonly grants = inject(DnsManagerService);
  private readonly zones = inject(AdminDnsZonesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = this.route.snapshot.data[DNS_DOMAINS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly listLink = this.adminMode ? ['/administration', 'dns-zones'] : ['/addons', 'domains'];
  readonly backLabel = this.adminMode
    ? $localize`:@@featureDnsManager-backToZones:Back to DNS zones`
    : $localize`:@@featureDnsManager-backToDomains:Back to domains`;
  readonly verifyLabel = $localize`:@@featureDnsManager-verifyDomain:Check delegation`;
  readonly assignLabel = $localize`:@@featureDnsManager-assignService:Assign to a service`;
  readonly unassignLabel = $localize`:@@featureDnsManager-unassignService:Remove from service`;
  readonly readLabel = $localize`:@@featureDnsManager-read:Read-only`;
  readonly writeLabel = $localize`:@@featureDnsManager-write:Writable`;
  readonly suspendedLabel = $localize`:@@featureDnsManager-suspended:Suspended`;
  readonly platformLabel = $localize`:@@featureDnsZones-kindPlatform:Platform`;
  readonly typeLabel = dnsDomainTypeLabel;
  readonly statusLabel = dnsDomainStatusLabel;
  readonly statusTone = dnsDomainStatusTone;
  readonly hostingLabel = dnsDomainHostingLabel;
  readonly subdomainOf = dnsSubdomainOfLabel;
  readonly nameserversMessage = dnsNameserversMessage;
  readonly removalMessage = dnsDomainRemovalMessage;

  readonly domainId = toSignal<string | null, null>(
    this.route.paramMap.pipe(
      map((params) => params.get('domainId')),
      filter((id): id is string => !!id),
      distinctUntilChanged(),
    ),
    { initialValue: null },
  );

  readonly domain = signal<DnsDomainDetail | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  private request?: Subscription;

  readonly platform = computed(() => {
    const domain = this.domain();

    return isAdminZone(domain) && domain.kind === 'platform';
  });
  readonly ownerEmail = computed(() => {
    const domain = this.domain();

    return isAdminZone(domain) ? domain.ownerEmail : null;
  });
  readonly subdomains = computed(() => {
    const domain = this.domain();

    return isAdminZone(domain) ? domain.subdomains : [];
  });
  readonly tabs = computed<DnsDomainTab[]>(() => (this.platform() ? ['subdomains'] : ['records', 'services']));
  private readonly selectedTab = signal<DnsDomainTab | null>(null);
  readonly activeTab = computed<DnsDomainTab>(() => {
    const selected = this.selectedTab();

    return selected && this.tabs().includes(selected) ? selected : this.tabs()[0];
  });
  readonly detailItems = computed(() => {
    const domain = this.domain();

    return domain ? dnsDomainDetailItems(domain) : [];
  });
  readonly readOnlyMessage = computed(() => dnsDomainReadOnlyMessage(this.domain()?.readOnlyReason ?? null));

  /** Stable while the page only refreshes services or status, so the records are not loaded again. */
  private readonly recordTarget = computed(
    () => {
      const domain = this.domain();

      if (!domain) return null;

      const holder = domain.type === 'subdomain' ? domain.services[0] : undefined;

      return { id: domain.id, type: domain.type, subscriptionId: holder?.subscriptionId, itemId: holder?.itemId };
    },
    {
      equal: (a, b) =>
        a?.id === b?.id && a?.type === b?.type && a?.subscriptionId === b?.subscriptionId && a?.itemId === b?.itemId,
    },
  );
  /** Null: a subdomain whose service has no server (its records cannot be reached). */
  readonly recordSource = computed<DnsRecordSource | null>(() => {
    const target = this.recordTarget();

    if (!target) return null;

    if (target.type === 'subdomain') {
      const { subscriptionId, itemId, id } = target;

      if (!subscriptionId || !itemId) return null;

      return {
        list: () => this.grants.listRecords(subscriptionId, itemId, id),
        create: (input) => this.grants.createRecord(subscriptionId, itemId, id, input),
        update: (recordId, input) => this.grants.updateRecord(subscriptionId, itemId, id, recordId, input),
        delete: (recordId) => this.grants.deleteRecord(subscriptionId, itemId, id, recordId),
      };
    }

    return {
      list: () => this.service.listRecords(target.id, this.adminMode),
      create: (input) => this.service.createRecord(target.id, input, this.adminMode),
      update: (recordId, input) => this.service.updateRecord(target.id, recordId, input, this.adminMode),
      delete: (recordId) => this.service.deleteRecord(target.id, recordId, this.adminMode),
    };
  });

  readonly serviceColumns: FpcTableColumn<DnsDomainService>[] = [
    {
      id: 'service',
      label: $localize`:@@featureDnsManager-colService:Service`,
      value: (row) => row.name,
      required: true,
    },
    {
      id: 'subscription',
      label: $localize`:@@featureDnsManager-colSubscription:Subscription`,
      value: (row) => row.subscriptionNumber ?? '-',
      mono: true,
    },
    {
      id: 'access',
      label: $localize`:@@featureDnsManager-colAccess:Customer access`,
      value: (row) => (row.access === 'write' ? this.writeLabel : this.readLabel),
      priority: 1,
    },
  ];
  readonly subdomainColumns: FpcTableColumn<DnsAdminSubdomain>[] = [
    {
      id: 'name',
      label: $localize`:@@featureDnsManager-subdomain:Subdomain`,
      value: (row) => row.name,
      required: true,
    },
    {
      id: 'customer',
      label: $localize`:@@featureDnsManager-colCustomer:Customer`,
      value: (row) => row.customerEmail ?? '-',
    },
    { id: 'service', label: $localize`:@@featureDnsManager-colService:Service`, value: (row) => row.serviceName },
    {
      id: 'access',
      label: $localize`:@@featureDnsManager-colAccess:Customer access`,
      value: (row) => (row.access === 'write' ? this.writeLabel : this.readLabel),
      priority: 1,
    },
    {
      id: 'created',
      label: $localize`:@@featureDnsManager-colAdded:Added`,
      value: (row) => formatBillingDate(row.createdAt),
      priority: 2,
    },
  ];
  readonly serviceRowId = (row: DnsDomainService): string => row.grantId;
  readonly subdomainRowId = (row: DnsAdminSubdomain): string => row.grantId;
  readonly serviceMenu = (row: DnsDomainService): FpcMenuItem[] => [
    ...(row.itemId ? [{ id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' }] : []),
    ...(row.removable
      ? [{ id: 'unassign', label: this.unassignLabel, icon: 'x-circle', danger: true, dividerBefore: true }]
      : []),
  ];

  // ---- Assign / unassign ----
  readonly assignOpen = signal(false);
  readonly assignable = signal<DnsAssignableService[]>([]);
  readonly assignableLoading = signal(false);
  readonly assignError = signal<string | null>(null);
  readonly assignItemId = signal('');
  readonly assignAccess = signal<DnsGrantAccess>('write');
  readonly unassignOpen = signal(false);
  readonly unassigning = signal<DnsDomainService | null>(null);
  readonly unassignMessage = computed(() => {
    const service = this.unassigning()?.name ?? '';
    const domain = this.domain()?.name ?? '';

    return $localize`:@@featureDnsManager-unassignMessage:Remove ${domain}:domain: from ${service}:service:? The domain and its records stay.`;
  });

  // ---- Delete ----
  readonly deleteOpen = signal(false);
  readonly deleteLabel = computed(() => {
    const domain = this.domain();

    return domain ? dnsDomainRemoveLabel(domain) : '';
  });
  readonly deleteMessage = computed(() => {
    const domain = this.domain();

    return domain ? dnsDomainRemoveMessage(domain) : '';
  });

  constructor() {
    effect(() => {
      const id = this.domainId();

      if (id) {
        untracked(() => {
          this.domain.set(null);
          this.load(id);
        });
      }
    });
  }

  tabLabel(tab: DnsDomainTab): string {
    switch (tab) {
      case 'records':
        return $localize`:@@featureDnsManager-tabRecords:Records`;
      case 'services':
        return $localize`:@@featureDnsManager-colServices:Services`;
      default:
        return $localize`:@@featureDnsManager-tabSubdomains:Subdomains`;
    }
  }

  onTabChange(tab: string | null): void {
    this.selectedTab.set(tab as DnsDomainTab | null);
  }

  reload(): void {
    const id = this.domainId();

    if (id) this.load(id);
  }

  openService(row: { subscriptionId: string; itemId: string | null }): void {
    if (!row.itemId) return;

    void this.router.navigate([
      this.adminMode ? '/administration/subscriptions' : '/subscriptions',
      row.subscriptionId,
      'services',
      row.itemId,
      'dns-manager',
    ]);
  }

  onServiceAction(row: DnsDomainService, action: string): void {
    if (action === 'open') {
      this.openService(row);
    } else if (action === 'unassign') {
      this.unassigning.set(row);
      this.unassignOpen.set(true);
    }
  }

  verify(): void {
    const domain = this.domain();

    if (!domain) return;

    const request$: Observable<{ status: DnsDomainDetail['status'] }> = this.adminMode
      ? this.zones.verifyZone(domain.id)
      : this.service.verify(domain.id);

    this.run(request$, (result) => {
      notifyDnsDomainVerified(this.notify, result);
      this.reload();
    });
  }

  openAssign(): void {
    const id = this.domainId();

    if (!id) return;

    this.assignable.set([]);
    this.assignItemId.set('');
    this.assignAccess.set('write');
    this.assignError.set(null);
    this.assignableLoading.set(true);
    this.assignOpen.set(true);
    this.service
      .assignableServices(id, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (services) => {
          this.assignable.set(services);
          this.assignItemId.set(services[0]?.itemId ?? '');
          this.assignableLoading.set(false);
        },
        error: (error: unknown) => {
          this.assignableLoading.set(false);
          this.assignError.set(dnsErrorMessage(error));
        },
      });
  }

  submitAssign(): void {
    const id = this.domainId();
    const target = this.assignable().find((service) => service.itemId === this.assignItemId());

    if (!id || !target) return;

    this.run(
      this.service.assign(
        id,
        {
          subscriptionId: target.subscriptionId,
          itemId: target.itemId,
          ...(this.adminMode ? { access: this.assignAccess() } : {}),
        },
        this.adminMode,
      ),
      () => {
        this.assignOpen.set(false);
        this.notify.success($localize`:@@featureDnsManager-domainAssigned:Domain assigned to this service.`);
        this.reload();
      },
      (message) => this.assignError.set(message),
    );
  }

  confirmUnassign(): void {
    const id = this.domainId();
    const service = this.unassigning();

    if (!id || !service) return;

    this.run(this.service.unassign(id, service.grantId, this.adminMode), () => {
      this.unassignOpen.set(false);
      this.notify.success($localize`:@@featureDnsManager-domainUnassigned:Domain removed from the service.`);
      this.reload();
    });
  }

  confirmDelete(): void {
    const id = this.domainId();

    if (!id) return;

    this.run(this.service.delete(id), () => {
      this.deleteOpen.set(false);
      this.notify.success($localize`:@@featureDnsManager-domainRemoved:Domain removed.`);
      void this.router.navigate(this.listLink);
    });
  }

  private load(id: string): void {
    const request$: Observable<DnsDomainDetail> = this.adminMode ? this.service.getAsAdmin(id) : this.service.get(id);

    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (domain) => {
        this.domain.set(domain);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(dnsErrorMessage(error));
      },
    });
  }

  private run<T>(request: Observable<T>, done: (result: T) => void, failed?: (message: string) => void): void {
    if (this.busy()) return;

    this.busy.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busy.set(false);
        done(result);
      },
      error: (error: unknown) => {
        const message = dnsErrorMessage(error);

        this.busy.set(false);

        if (failed) failed(message);
        else this.notify.error(message);
      },
    });
  }
}
