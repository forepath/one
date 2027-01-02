import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcKeyValueListComponent,
  FpcPageHeaderComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { distinctUntilChanged, filter, map } from 'rxjs';

import {
  DNS_DOMAINS_ADMIN_ROUTE_DATA_KEY,
  DNS_DOMAINS_PAGE,
  DNS_ZONES_PAGE,
} from '../../constants/dns-manager.constants';
import { DNS_DOMAIN_TAB_LABELS } from '../../labels/dns-manager.labels';
import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import type { DnsDomainTab } from '../../types/dns-domains.types';
import type { DnsRecordTarget } from '../../types/dns-records.types';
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
  isDnsAdminZone,
  notifyDnsDomainVerified,
} from '../../utils/dns-domains.utils';
import { dnsDomainRecordTarget, isSameDnsRecordTarget } from '../../utils/dns-records.utils';
import { DnsDomainServicesComponent } from '../dns-domain-services/dns-domain-services.component';
import { DnsRecordsTableComponent } from '../dns-records-table/dns-records-table.component';
import { DnsZoneSubdomainsComponent } from '../dns-zone-subdomains/dns-zone-subdomains.component';

/**
 * One domain: records and the services it is assigned to. Customers open own domains and the subdomains of their
 * services (records of subdomains are read and written through the service); admins open any zone, for platform zones
 * the subdomains in use instead of records (those are managed at the provider).
 */
@Component({
  selector: 'decabill-dns-domain-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DnsDomainServicesComponent,
    DnsRecordsTableComponent,
    DnsZoneSubdomainsComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcKeyValueListComponent,
    FpcPageHeaderComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
  ],
  templateUrl: './dns-domain-detail-page.component.html',
  styleUrl: './dns-domain-detail-page.component.scss',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DnsDomainDetailPageComponent {
  private readonly facade = inject(DnsManagerFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly notify = inject(NOTIFY);

  readonly adminMode = this.route.snapshot.data[DNS_DOMAINS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly listLink = this.adminMode ? DNS_ZONES_PAGE : DNS_DOMAINS_PAGE;
  readonly backLabel = this.adminMode
    ? $localize`:@@dns-manager-backToZones:Back to DNS zones`
    : $localize`:@@dns-manager-backToDomains:Back to domains`;
  readonly verifyLabel = $localize`:@@dns-manager-verifyDomain:Check delegation`;
  readonly platformLabel = $localize`:@@dns-manager-zone-kindPlatform:Platform`;
  readonly tabLabels = DNS_DOMAIN_TAB_LABELS;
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

  readonly domain = toSignal(this.facade.value$('domain'), { initialValue: null });
  readonly loading = toSignal(this.facade.loading$('domain'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('domain'), { initialValue: null });
  readonly busy = toSignal(this.facade.busy$('domains'), { initialValue: false });

  readonly platform = computed(() => {
    const domain = this.domain();

    return isDnsAdminZone(domain) && domain.kind === 'platform';
  });
  readonly ownerEmail = computed(() => {
    const domain = this.domain();

    return isDnsAdminZone(domain) ? domain.ownerEmail : null;
  });
  readonly subdomains = computed(() => {
    const domain = this.domain();

    return isDnsAdminZone(domain) ? domain.subdomains : [];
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

  /**
   * Stable while the page only refreshes services or status, so the records are not loaded again. Null: a subdomain
   * whose service has no server (its records cannot be reached).
   */
  readonly recordTarget = computed<DnsRecordTarget | null>(
    () => {
      const domain = this.domain();

      return domain ? dnsDomainRecordTarget(domain, this.adminMode) : null;
    },
    { equal: isSameDnsRecordTarget },
  );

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
    inject(DestroyRef).onDestroy(() => this.facade.closeView('domain'));
    effect(() => {
      const domainId = this.domainId();

      if (domainId) {
        untracked(() => this.facade.load({ kind: 'domain', domainId, adminMode: this.adminMode }, { reset: true }));
      }
    });
    this.facade
      .changed$('verifyDomain')
      .pipe(takeUntilDestroyed())
      .subscribe((result) => {
        notifyDnsDomainVerified(this.notify, result);
        this.reload();
      });
    this.facade
      .changed$('deleteDomain')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.deleteOpen.set(false);
        this.notify.success($localize`:@@dns-manager-domainRemoved:Domain removed.`);
        void this.router.navigate(this.listLink);
      });
    this.facade
      .refused$('domains')
      .pipe(
        takeUntilDestroyed(),
        filter(({ kind }) => kind !== 'assignDomain'),
      )
      .subscribe(({ message }) => this.notify.error(message));
  }

  onTabChange(tab: string | null): void {
    this.selectedTab.set(tab as DnsDomainTab | null);
  }

  reload(): void {
    const domainId = this.domainId();

    if (domainId) this.facade.load({ kind: 'domain', domainId, adminMode: this.adminMode });
  }

  verify(): void {
    const domain = this.domain();

    if (domain && !this.busy()) {
      this.facade.change({ kind: 'verifyDomain', domainId: domain.id, adminMode: this.adminMode });
    }
  }

  confirmDelete(): void {
    const domainId = this.domainId();

    if (domainId && !this.busy()) this.facade.change({ kind: 'deleteDomain', domainId });
  }
}
