import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AdminArticleOrdersService,
  AdminBillingService,
  AdminCustomerProfilesService,
  AdminOffersService,
  AdminProjectsService,
  AdminShipmentsService,
  type AdminCustomerProfileDetail,
  type CustomerProfileOverview,
  type CustomerReferenceItem,
  type ProfileTrustScoreDetail,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcKeyValueListComponent,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  fpcCopyText,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';

import { accountingMonthLabel, accountingSeriesChart } from '../../accounting/accounting-ui';
import { AdminArticleOrdersPageComponent } from '../../admin-article-orders-page/admin-article-orders-page.component';
import { AdminBillingPageComponent } from '../../admin-billing-page/admin-billing-page.component';
import { AdminOffersPageComponent } from '../../admin-offers-page/admin-offers-page.component';
import { AdminProjectsPageComponent } from '../../admin-projects-page/admin-projects-page.component';
import { AdminShipmentsPageComponent } from '../../admin-shipments-page/admin-shipments-page.component';
import { AdminSubscriptionsPageComponent } from '../../admin-subscriptions-page/admin-subscriptions-page.component';
import { getCustomerTypeLabel, getVatIdValidationStatusLabel } from '../../billing-status-labels';
import { CostCenterChartComponent } from '../../cost-centers/cost-center-chart/cost-center-chart.component';
import { CustomerReferenceDialogsComponent } from '../../customer-references/customer-reference-dialogs/customer-reference-dialogs.component';
import { CustomerReferencesRegistryComponent } from '../../customer-references/customer-references-registry/customer-references-registry.component';
import { LinkedDocumentsComponent } from '../../documents/linked-documents/linked-documents.component';
import { CustomerCloudAccountsComponent } from '../customer-cloud-accounts/customer-cloud-accounts.component';
import { CustomerDnsAccountsComponent } from '../customer-dns-accounts/customer-dns-accounts.component';
import { CustomerDunningCasesComponent } from '../customer-dunning-cases/customer-dunning-cases.component';
import { ProfileAccountActionsComponent } from '../profile-account-actions/profile-account-actions.component';
import { ProfileAccountPanelComponent } from '../profile-account-panel/profile-account-panel.component';
import { PROFILE_DETAIL_HOST, parseProfileTab, type ProfileHostAction } from '../profile-detail-host';
import { formatCurrencyAmounts, monthsAgoIso, profileDisplayName, todayIso } from '../profile-detail.util';
import { profileTrustBadgeColor, profileTrustLevelLabel } from '../profile-trust-labels';
import { ProfileTrustPanelComponent } from '../profile-trust-panel/profile-trust-panel.component';

export const CUSTOMER_PROFILE_TABS = [
  'overview',
  'subscriptions',
  'invoices',
  'offers',
  'orders',
  'shipments',
  'dunning',
  'projects',
  'documents',
  'references',
  'cloud-accounts',
  'dns-accounts',
] as const;
export type CustomerProfileTab = (typeof CUSTOMER_PROFILE_TABS)[number];

const LIST_ROOT = '/administration/customer-profiles';

/**
 * Administration → Customer profiles → one customer: master data, trust score, the account behind it and every
 * record that belongs to it (subscriptions, invoices, offers, orders, shipments, dunning, projects, documents,
 * references). Edit / custom data / trust / delete reuse the list page's modals (parent route, see
 * {@link PROFILE_DETAIL_HOST}).
 */
@Component({
  selector: 'framework-customer-profile-detail-page',
  standalone: true,
  imports: [
    CustomerCloudAccountsComponent,
    CustomerDnsAccountsComponent,
    RouterLink,
    AdminBillingPageComponent,
    AdminSubscriptionsPageComponent,
    AdminOffersPageComponent,
    AdminArticleOrdersPageComponent,
    AdminShipmentsPageComponent,
    AdminProjectsPageComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcKeyValueListComponent,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    CostCenterChartComponent,
    CustomerReferenceDialogsComponent,
    CustomerReferencesRegistryComponent,
    CustomerDunningCasesComponent,
    LinkedDocumentsComponent,
    ProfileAccountActionsComponent,
    ProfileAccountPanelComponent,
    ProfileTrustPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-profile-detail-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class CustomerProfileDetailPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject(PROFILE_DETAIL_HOST, { optional: true });
  private readonly profilesService = inject(AdminCustomerProfilesService);
  private readonly billingService = inject(AdminBillingService);
  private readonly offersService = inject(AdminOffersService);
  private readonly ordersService = inject(AdminArticleOrdersService);
  private readonly shipmentsService = inject(AdminShipmentsService);
  private readonly projectsService = inject(AdminProjectsService);

  readonly listRoot = LIST_ROOT;
  readonly tabs = CUSTOMER_PROFILE_TABS;
  private readonly params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  readonly profileId = computed(() => this.params().get('profileId') ?? '');
  readonly activeTab = computed(() => parseProfileTab(this.params().get('tab'), CUSTOMER_PROFILE_TABS));

  readonly profile = signal<AdminCustomerProfileDetail | null>(null);
  readonly overview = signal<CustomerProfileOverview | null>(null);
  readonly trust = signal<ProfileTrustScoreDetail | null>(null);
  readonly trustLoading = signal(false);
  readonly trustRefreshing = signal(false);
  readonly revenueChart = signal<ReturnType<typeof accountingSeriesChart>>(null);
  readonly revenueLoading = signal(false);
  readonly loading = signal(false);
  readonly referencesReload = signal(0);
  readonly referenceCreateOpen = signal(false);
  readonly referenceDetailsOpen = signal(false);
  readonly referenceDetailsItem = signal<CustomerReferenceItem | null>(null);
  readonly error = signal<string | null>(null);

  readonly backLabel = $localize`:@@featureProfileDetail-back:Back to the list`;
  readonly editLabel = $localize`:@@featureProfileDetail-edit:Edit`;
  readonly customDataLabel = $localize`:@@featureProfileDetail-customData:Custom data`;
  readonly deleteLabel = $localize`:@@featureProfileDetail-delete:Delete`;
  readonly copyIdLabel = $localize`:@@featureProfileDetail-copyId:Copy ID`;
  readonly detailsTitle = $localize`:@@featureProfileDetail-details:Details`;
  readonly trustTitle = $localize`:@@featureProfileDetail-trust:Trust score`;
  readonly recomputeLabel = $localize`:@@featureProfileTrust-recompute:Recompute`;
  readonly accountTitle = $localize`:@@featureProfileDetail-account:Account`;
  readonly revenueTitle = $localize`:@@featureProfileDetail-revenue:Revenue (last 12 months)`;
  readonly openInListLabel = $localize`:@@featureProfileDetail-openInList:Open in list`;

  readonly title = computed(() => profileDisplayName(this.profile(), this.profile()?.customerNumber ?? ''));
  readonly trustLevelLabel = computed(() =>
    profileTrustLevelLabel(this.overview()?.trust.level ?? this.profile()?.trustLevel),
  );
  readonly trustBadgeColor = computed(() =>
    profileTrustBadgeColor(this.overview()?.trust.level ?? this.profile()?.trustLevel),
  );
  readonly userId = computed(() => this.profile()?.userId ?? this.overview()?.userId ?? '');

  readonly items = computed<FpcKeyValueItem[]>(() => {
    const p = this.profile();

    if (!p) return [];

    const address = [
      p.addressLine1,
      p.addressLine2,
      [p.postalCode, p.city].filter(Boolean).join(' '),
      p.state,
      p.country,
    ]
      .filter((part) => !!part && String(part).trim())
      .join(', ');

    return [
      {
        key: 'number',
        label: $localize`:@@featureProfileDetail-customerNumber:Customer number`,
        value: p.customerNumber,
        mono: true,
      },
      {
        key: 'type',
        label: $localize`:@@featureProfileDetail-customerType:Customer type`,
        value: getCustomerTypeLabel(p.customerType),
      },
      { key: 'email', label: $localize`:@@featureProfileDetail-email:Email`, value: p.email || '-' },
      { key: 'phone', label: $localize`:@@featureProfileDetail-phone:Phone`, value: p.phone || '-' },
      { key: 'address', label: $localize`:@@featureProfileDetail-address:Address`, value: address || '-' },
      {
        key: 'vat',
        label: $localize`:@@featureProfileDetail-vatId:VAT ID`,
        value: p.vatId || '-',
        hint: p.vatId ? getVatIdValidationStatusLabel(p.vatIdValidationStatus) : null,
      },
      {
        key: 'currency',
        label: $localize`:@@featureProfileDetail-currency:Billing currency`,
        value: p.effectiveCurrency ?? '-',
      },
      {
        key: 'datev',
        label: $localize`:@@featureProfileDetail-datevDebtor:DATEV debtor number`,
        value: p.datevDebtorNumber ?? '-',
        mono: true,
      },
      {
        key: 'created',
        label: $localize`:@@featureProfileDetail-created:Created`,
        value: formatBillingDate(p.createdAt),
      },
    ];
  });

  // --- Related lists -------------------------------------------------------------------------------------------

  constructor() {
    effect(() => {
      const id = this.profileId();

      if (id) this.loadAll(id);
    });

    this.host?.profileMutations.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event.id !== this.profileId()) return;

      if (event.type === 'deleted') {
        void this.router.navigateByUrl(LIST_ROOT);
      } else {
        this.loadAll(event.id);
      }
    });
  }

  tabLabel(tab: CustomerProfileTab): string {
    switch (tab) {
      case 'overview':
        return $localize`:@@featureProfileDetail-tabOverview:Overview`;
      case 'subscriptions':
        return $localize`:@@featureProfileDetail-tabSubscriptions:Subscriptions`;
      case 'invoices':
        return $localize`:@@featureProfileDetail-tabInvoices:Invoices`;
      case 'offers':
        return $localize`:@@featureProfileDetail-tabOffers:Offers`;
      case 'orders':
        return $localize`:@@featureProfileDetail-tabOrders:Orders`;
      case 'shipments':
        return $localize`:@@featureProfileDetail-tabShipments:Shipments`;
      case 'dunning':
        return $localize`:@@featureProfileDetail-tabDunning:Dunning`;
      case 'projects':
        return $localize`:@@featureProfileDetail-tabProjects:Projects`;
      case 'documents':
        return $localize`:@@featureProfileDetail-tabDocuments:Documents`;
      case 'references':
        return $localize`:@@featureProfileDetail-tabReferences:References`;
      case 'cloud-accounts':
        return $localize`:@@featureProfileDetail-tabCloudAccounts:Cloud accounts`;
      case 'dns-accounts':
        return $localize`:@@featureProfileDetail-tabDnsAccounts:DNS accounts`;
    }
  }

  onTabChange(tab: string | null): void {
    void this.router.navigate([LIST_ROOT, this.profileId(), parseProfileTab(tab, CUSTOMER_PROFILE_TABS)]);
  }

  run(action: ProfileHostAction): void {
    const profile = this.profile();

    if (profile) this.host?.runProfileAction(action, profile);
  }

  copyId(): void {
    fpcCopyText(this.profileId());
  }

  recomputeTrust(): void {
    const id = this.profileId();

    if (!id || this.trustRefreshing()) return;

    this.trustRefreshing.set(true);
    this.profilesService.recomputeTrustScore(id).subscribe({
      next: (detail) => {
        this.trust.set(detail as ProfileTrustScoreDetail);
        this.trustRefreshing.set(false);
        this.loadOverview(id);
      },
      error: () => this.trustRefreshing.set(false),
    });
  }

  onAccountChanged(): void {
    const id = this.profileId();

    this.loadOverview(id);
    this.loadTrust(id);
  }

  money(amounts: CustomerProfileOverview['counts']['openBalance'] | undefined): string {
    return formatCurrencyAmounts(amounts);
  }

  private loadAll(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.profilesService.getById(id).subscribe({
      next: (profile) => {
        this.profile.set(profile);
        this.loading.set(false);
        this.loadRevenue(profile.userId);
      },
      error: () => {
        this.loading.set(false);
        this.error.set($localize`:@@featureProfileDetail-notFound:The profile could not be loaded.`);
      },
    });
    this.loadOverview(id);
    this.loadTrust(id);
  }

  private loadOverview(id: string): void {
    this.profilesService.getOverview(id).subscribe({
      next: (overview) => this.overview.set(overview),
      error: () => this.overview.set(null),
    });
  }

  private loadTrust(id: string): void {
    this.trustLoading.set(true);
    this.profilesService.getTrustScore(id).subscribe({
      next: (detail) => {
        this.trust.set(detail as ProfileTrustScoreDetail);
        this.trustLoading.set(false);
      },
      error: () => {
        this.trust.set(null);
        this.trustLoading.set(false);
      },
    });
  }

  private loadRevenue(userId: string): void {
    this.revenueLoading.set(true);
    this.billingService
      .getStatisticsSummary({ userId, from: monthsAgoIso(11), to: todayIso(), groupBy: 'month' })
      .subscribe({
        next: (summary) => {
          this.revenueChart.set(
            accountingSeriesChart(
              'bar',
              summary.series.map((point) => accountingMonthLabel(point.period)),
              [{ name: this.revenueTitle, data: summary.series.map((point) => point.totalGross) }],
              { money: true, currency: summary.currency, colors: ['var(--bs-primary)'] },
            ),
          );
          this.revenueLoading.set(false);
        },
        error: () => {
          this.revenueChart.set(null);
          this.revenueLoading.set(false);
        },
      });
  }
}
