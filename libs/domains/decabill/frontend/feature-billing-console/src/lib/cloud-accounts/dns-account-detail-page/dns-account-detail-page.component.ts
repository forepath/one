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
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  CustomerDnsAccountsService,
  type CustomerDnsAccount,
  type CustomerDnsAccountOptions,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcKeyValueListComponent,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';
import { distinctUntilChanged, filter, forkJoin, map } from 'rxjs';

import { DNS_ACCOUNT_SECTIONS } from '../../contributors/contributor-ui.types';
import { ContributorTabComponent } from '../../service-detail-page/contributor-tab/contributor-tab.component';
import {
  cloudAccountStatusLabel,
  cloudAccountStatusTone,
  customerAccountAvailabilityLabel,
  customerAccountAvailabilityTone,
} from '../cloud-accounts.util';
import { DnsAccountModalComponent } from '../dns-account-modal/dns-account-modal.component';
import { dnsAccountsErrorMessage, dnsVerificationErrorLabel, notifyDnsAccountVerified } from '../dns-accounts.util';

export const DNS_ACCOUNT_TABS = ['overview', 'domains'] as const;
export type DnsAccountTab = (typeof DNS_ACCOUNT_TABS)[number];

/** Overview items of a DNS account (no credentials: only which fields are configured is known). */
export function dnsAccountOverviewItems(account: CustomerDnsAccount): FpcKeyValueItem[] {
  return [
    { key: 'provider', label: $localize`:@@featureCloudAccounts-provider:Provider`, value: account.providerName },
    {
      key: 'status',
      label: $localize`:@@featureCloudAccounts-colStatus:Status`,
      value: cloudAccountStatusLabel(account.status),
    },
    {
      key: 'lastVerified',
      label: $localize`:@@featureCloudAccounts-lastVerified:Last verified`,
      value: formatBillingDateTime(account.lastVerifiedAt),
    },
    {
      key: 'lastError',
      label: $localize`:@@featureCloudAccounts-lastError:Last verification problem`,
      value: dnsVerificationErrorLabel(account.lastVerificationError) ?? '-',
    },
    {
      key: 'domains',
      label: $localize`:@@featureDnsAccounts-connectedDomains:Connected domains`,
      value: account.domainCount,
    },
    {
      key: 'active',
      label: $localize`:@@featureDnsAccounts-availability:Available for further domains`,
      value: account.isActive ? $localize`:@@featureCloudAccounts-yes:Yes` : $localize`:@@featureCloudAccounts-no:No`,
    },
    {
      key: 'created',
      label: $localize`:@@featureCloudAccounts-createdAt:Added`,
      value: formatBillingDate(account.createdAt),
    },
  ];
}

/** One DNS account of the signed-in customer: overview and the domains connected through it. */
@Component({
  selector: 'framework-dns-account-detail-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ContributorTabComponent,
    DnsAccountModalComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcKeyValueListComponent,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
  ],
  templateUrl: './dns-account-detail-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DnsAccountDetailPageComponent {
  private readonly service = inject(CustomerDnsAccountsService);
  private readonly route = inject(ActivatedRoute);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureDnsAccounts-detailTitle:DNS account`;
  readonly backLabel = $localize`:@@featureDnsAccounts-back:Back to DNS accounts`;
  readonly editLabel = $localize`:@@featureDnsAccounts-editTitle:Edit DNS account`;
  readonly verifyLabel = $localize`:@@featureCloudAccounts-verify:Verify`;
  readonly detailsTitle = $localize`:@@featureCloudAccounts-detailsTitle:Details`;
  readonly tabs = DNS_ACCOUNT_TABS;
  readonly domainSections = inject(DNS_ACCOUNT_SECTIONS);
  readonly availabilityLabel = customerAccountAvailabilityLabel;
  readonly availabilityTone = customerAccountAvailabilityTone;
  readonly statusTone = cloudAccountStatusTone;
  readonly statusLabel = cloudAccountStatusLabel;

  readonly accountId = toSignal<string | null, null>(
    this.route.paramMap.pipe(
      map((params) => params.get('id')),
      filter((id): id is string => !!id),
      distinctUntilChanged(),
    ),
    { initialValue: null },
  );

  readonly account = signal<CustomerDnsAccount | null>(null);
  readonly options = signal<CustomerDnsAccountOptions | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly activeTab = signal<DnsAccountTab>('overview');
  readonly editOpen = signal(false);

  readonly overviewItems = computed(() => {
    const account = this.account();

    return account ? dnsAccountOverviewItems(account) : [];
  });

  readonly sectionInputs = computed(() => ({ account: this.account(), changed: () => this.reload() }));

  constructor() {
    effect(() => {
      const id = this.accountId();

      if (id) untracked(() => this.load(id));
    });
  }

  tabLabel(tab: DnsAccountTab): string {
    return tab === 'overview'
      ? $localize`:@@featureCloudAccounts-tabOverview:Overview`
      : $localize`:@@featureDnsAccounts-tabDomains:Domains`;
  }

  onTabChange(tab: string | null): void {
    this.activeTab.set(tab === 'domains' ? 'domains' : 'overview');
  }

  reload(): void {
    const id = this.accountId();

    if (id) this.load(id);
  }

  verify(): void {
    const account = this.account();

    if (!account || this.busy()) return;

    this.busy.set(true);
    this.service
      .verify(account.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.account.set(updated);
          notifyDnsAccountVerified(this.notify, updated);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notify.error(dnsAccountsErrorMessage(error));
        },
      });
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ account: this.service.get(id), options: this.service.options() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ account, options }) => {
          this.account.set(account);
          this.options.set(options);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(dnsAccountsErrorMessage(error));
        },
      });
  }
}
