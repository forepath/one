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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  CustomerCloudAccountsService,
  type CustomerCloudAccount,
  type CustomerCloudAccountOptions,
  type CustomerCloudAccountService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcKeyValueListComponent,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcBadgeTone,
  type FpcKeyValueItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { distinctUntilChanged, filter, forkJoin, map } from 'rxjs';

import { CloudAccountModalComponent } from '../cloud-account-modal/cloud-account-modal.component';
import { notifyCloudAccountVerified } from '../cloud-accounts-page/cloud-accounts-page.component';
import {
  cloudAccountOptionsOfKind,
  cloudAccountServiceLink,
  cloudAccountsErrorMessage,
  cloudAccountStatusLabel,
  cloudAccountStatusTone,
  cloudVerificationErrorLabel,
  customerAccountAvailabilityLabel,
  customerAccountAvailabilityTone,
} from '../cloud-accounts.util';

export const CLOUD_ACCOUNT_TABS = ['overview', 'services'] as const;
export type CloudAccountTab = (typeof CLOUD_ACCOUNT_TABS)[number];

/** Overview items of an account (no credentials: only which fields are configured is known). */
export function cloudAccountOverviewItems(account: CustomerCloudAccount): FpcKeyValueItem[] {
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
      value: cloudVerificationErrorLabel(account.lastVerificationError) ?? '-',
    },
    {
      key: 'serviceTypes',
      label: $localize`:@@featureCloudAccounts-serviceTypes:Service types`,
      value: account.serviceTypes.map((type) => type.name).join(', ') || '-',
    },
    {
      key: 'services',
      label: $localize`:@@featureCloudAccounts-activeServices:Running services`,
      value: account.activeServicesCount,
    },
    {
      key: 'active',
      label: $localize`:@@featureCloudAccounts-availability:Available for new orders`,
      value: account.isActive ? $localize`:@@featureCloudAccounts-yes:Yes` : $localize`:@@featureCloudAccounts-no:No`,
    },
    {
      key: 'created',
      label: $localize`:@@featureCloudAccounts-createdAt:Added`,
      value: formatBillingDate(account.createdAt),
    },
  ];
}

/** One cloud account of the signed-in customer: overview and the services running in it. */
@Component({
  selector: 'framework-cloud-account-detail-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    CloudAccountModalComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcKeyValueListComponent,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './cloud-account-detail-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class CloudAccountDetailPageComponent {
  private readonly service = inject(CustomerCloudAccountsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureCloudAccounts-detailTitle:Cloud account`;
  readonly backLabel = $localize`:@@featureCloudAccounts-back:Back to cloud accounts`;
  readonly editLabel = $localize`:@@featureCloudAccounts-editTitle:Edit cloud account`;
  readonly verifyLabel = $localize`:@@featureCloudAccounts-verify:Verify`;
  readonly detailsTitle = $localize`:@@featureCloudAccounts-detailsTitle:Details`;
  readonly leftLabel = $localize`:@@featureCloudAccounts-leftInCloud:Left in your cloud`;
  readonly tabs = CLOUD_ACCOUNT_TABS;
  readonly availabilityLabel = customerAccountAvailabilityLabel;
  readonly availabilityTone = customerAccountAvailabilityTone;

  readonly accountId = toSignal<string | null, null>(
    this.route.paramMap.pipe(
      map((params) => params.get('id')),
      filter((id): id is string => !!id),
      distinctUntilChanged(),
    ),
    { initialValue: null },
  );

  readonly account = signal<CustomerCloudAccount | null>(null);
  /** Registrar accounts are listed in their own section. */
  readonly backLink = computed(() =>
    this.account()?.serviceKind === 'domain' ? '/cloud-accounts/domains' : '/cloud-accounts',
  );
  readonly options = signal<CustomerCloudAccountOptions | null>(null);
  readonly services = signal<CustomerCloudAccountService[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly activeTab = signal<CloudAccountTab>('overview');
  readonly editOpen = signal(false);

  readonly overviewItems = computed(() => {
    const account = this.account();

    return account ? cloudAccountOverviewItems(account) : [];
  });

  readonly serviceColumns: FpcTableColumn<CustomerCloudAccountService>[] = [
    {
      id: 'service',
      label: $localize`:@@featureCloudAccounts-colService:Service`,
      value: (row) => row.displayName || row.hostname || row.planName,
      required: true,
    },
    { id: 'plan', label: $localize`:@@featureCloudAccounts-colPlan:Plan`, value: (row) => row.planName },
    {
      id: 'subscription',
      label: $localize`:@@featureCloudAccounts-colSubscription:Subscription`,
      value: (row) => row.subscriptionNumber ?? '-',
      mono: true,
      priority: 1,
    },
    {
      id: 'status',
      label: $localize`:@@featureCloudAccounts-colStatus:Status`,
      value: (row) => row.subscriptionStatus,
    },
  ];

  constructor() {
    effect(() => {
      const id = this.accountId();

      if (id) untracked(() => this.load(id));
    });
  }

  tabLabel(tab: CloudAccountTab): string {
    return tab === 'overview'
      ? $localize`:@@featureCloudAccounts-tabOverview:Overview`
      : $localize`:@@featureCloudAccounts-tabServices:Services`;
  }

  onTabChange(tab: string | null): void {
    this.activeTab.set(tab === 'services' ? 'services' : 'overview');
  }

  statusTone(account: CustomerCloudAccount): FpcBadgeTone {
    return cloudAccountStatusTone(account.status);
  }

  statusLabel(account: CustomerCloudAccount): string {
    return cloudAccountStatusLabel(account.status);
  }

  openService(row: CustomerCloudAccountService): void {
    void this.router.navigate(cloudAccountServiceLink(row.subscriptionId, row.itemId));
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
          notifyCloudAccountVerified(this.notify, updated);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notify.error(cloudAccountsErrorMessage(error));
        },
      });
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ account: this.service.get(id), services: this.service.services(id), options: this.service.options() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ account, services, options }) => {
          this.account.set(account);
          this.services.set(services);
          this.options.set(cloudAccountOptionsOfKind(options, account.serviceKind ?? 'server'));
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(cloudAccountsErrorMessage(error));
        },
      });
  }
}
