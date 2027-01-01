import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AdminSupplierInvoicesService,
  AdminSupplierProfilesService,
  type AdminSupplierProfileDetail,
  type ProfileTrustScoreDetail,
  type SupplierContractResponse,
  type SupplierProfileOverview,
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
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { map, of, type Observable } from 'rxjs';

import { accountingMonthLabel, accountingSeriesChart } from '../../accounting/accounting-ui';
import { AdminBillingPageComponent } from '../../admin-billing-page/admin-billing-page.component';
import { getCustomerTypeLabel, getVatIdValidationStatusLabel } from '../../billing-status-labels';
import { CostCenterChartComponent } from '../../cost-centers/cost-center-chart/cost-center-chart.component';
import { LinkedDocumentsComponent } from '../../documents/linked-documents/linked-documents.component';
import { PROFILE_DETAIL_HOST, parseProfileTab, type ProfileHostAction } from '../profile-detail-host';
import { formatCurrencyAmounts, monthsAgoIso, profileDisplayName, todayIso } from '../profile-detail.util';
import {
  ProfileRelatedListComponent,
  type ProfileRelatedPage,
  type ProfileRelatedQuery,
} from '../profile-related-list/profile-related-list.component';
import { profileTrustBadgeColor, profileTrustLevelLabel } from '../profile-trust-labels';
import { ProfileTrustPanelComponent } from '../profile-trust-panel/profile-trust-panel.component';
import { SupplierArticlesComponent } from '../supplier-articles/supplier-articles.component';

export const SUPPLIER_PROFILE_TABS = ['overview', 'invoices', 'contracts', 'articles', 'documents'] as const;
export type SupplierProfileTab = (typeof SUPPLIER_PROFILE_TABS)[number];

const LIST_ROOT = '/administration/supplier-profiles';

/**
 * Administration → Supplier profiles → one supplier: master data, trust score (data + invoice behaviour), spend and
 * the supplier's invoices, contracts, articles and documents. Suppliers have no account.
 */
@Component({
  selector: 'framework-supplier-profile-detail-page',
  standalone: true,
  imports: [
    RouterLink,
    AdminBillingPageComponent,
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
    LinkedDocumentsComponent,
    ProfileRelatedListComponent,
    SupplierArticlesComponent,
    ProfileTrustPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './supplier-profile-detail-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class SupplierProfileDetailPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject(PROFILE_DETAIL_HOST, { optional: true });
  private readonly profilesService = inject(AdminSupplierProfilesService);
  private readonly invoicesService = inject(AdminSupplierInvoicesService);

  readonly listRoot = LIST_ROOT;
  readonly tabs = SUPPLIER_PROFILE_TABS;
  private readonly params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  readonly profileId = computed(() => this.params().get('profileId') ?? '');
  readonly activeTab = computed(() => parseProfileTab(this.params().get('tab'), SUPPLIER_PROFILE_TABS));

  readonly profile = signal<AdminSupplierProfileDetail | null>(null);
  readonly overview = signal<SupplierProfileOverview | null>(null);
  readonly trust = signal<ProfileTrustScoreDetail | null>(null);
  readonly trustLoading = signal(false);
  readonly trustRefreshing = signal(false);
  readonly spendChart = signal<ReturnType<typeof accountingSeriesChart>>(null);
  readonly spendLoading = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly backLabel = $localize`:@@featureProfileDetail-back:Back to the list`;
  readonly editLabel = $localize`:@@featureProfileDetail-edit:Edit`;
  readonly customDataLabel = $localize`:@@featureProfileDetail-customData:Custom data`;
  readonly deleteLabel = $localize`:@@featureProfileDetail-delete:Delete`;
  readonly copyIdLabel = $localize`:@@featureProfileDetail-copyId:Copy ID`;
  readonly detailsTitle = $localize`:@@featureProfileDetail-details:Details`;
  readonly trustTitle = $localize`:@@featureProfileDetail-trust:Trust score`;
  readonly recomputeLabel = $localize`:@@featureProfileTrust-recompute:Recompute`;
  readonly spendTitle = $localize`:@@featureProfileDetail-spend:Spend (last 12 months)`;
  readonly openInListLabel = $localize`:@@featureProfileDetail-openInList:Open in list`;

  readonly title = computed(() => profileDisplayName(this.profile(), this.profile()?.supplierNumber ?? ''));
  readonly trustLevel = computed(() => this.overview()?.trust.level ?? this.profile()?.trustLevel ?? null);
  readonly trustLevelLabel = computed(() => profileTrustLevelLabel(this.trustLevel()));
  readonly trustBadgeColor = computed(() => profileTrustBadgeColor(this.trustLevel()));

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
        label: $localize`:@@featureProfileDetail-supplierNumber:Supplier number`,
        value: p.supplierNumber,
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
        key: 'ourNumber',
        label: $localize`:@@featureProfileDetail-ourCustomerNumber:Our customer number`,
        value: p.ourCustomerNumber || '-',
      },
      {
        key: 'datev',
        label: $localize`:@@featureProfileDetail-datevCreditor:DATEV creditor number`,
        value: p.datevCreditorNumber ?? '-',
        mono: true,
      },
      {
        key: 'created',
        label: $localize`:@@featureProfileDetail-created:Created`,
        value: formatBillingDate(p.createdAt),
      },
    ];
  });

  readonly contractColumns: FpcTableColumn<SupplierContractResponse>[] = [
    {
      id: 'number',
      label: $localize`:@@featureProfileDetail-colContractNumber:Contract number`,
      value: (row) => row.contractNumber,
      mono: true,
      required: true,
    },
    {
      id: 'created',
      label: $localize`:@@featureProfileDetail-colCreated:Created`,
      value: (row) => formatBillingDate(row.createdAt),
    },
  ];

  /** Contracts are a short, unpaged list per supplier (search on the number). */
  readonly loadContracts = (q: ProfileRelatedQuery): Observable<ProfileRelatedPage<SupplierContractResponse>> =>
    q.offset > 0
      ? of({ items: [], total: 0 })
      : this.profilesService
          .listContracts(this.profileId(), q.search)
          .pipe(map((items) => ({ items, total: items.length })));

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

  tabLabel(tab: SupplierProfileTab): string {
    switch (tab) {
      case 'overview':
        return $localize`:@@featureProfileDetail-tabOverview:Overview`;
      case 'invoices':
        return $localize`:@@featureProfileDetail-tabInvoices:Invoices`;
      case 'contracts':
        return $localize`:@@featureProfileDetail-tabContracts:Contracts`;
      case 'articles':
        return $localize`:@@featureProfileDetail-tabArticles:Articles`;
      case 'documents':
        return $localize`:@@featureProfileDetail-tabDocuments:Documents`;
    }
  }

  onTabChange(tab: string | null): void {
    void this.router.navigate([LIST_ROOT, this.profileId(), parseProfileTab(tab, SUPPLIER_PROFILE_TABS)]);
  }

  run(action: ProfileHostAction): void {
    const profile = this.profile();

    if (profile) this.host?.runProfileAction(action, profile);
  }

  copyId(): void {
    fpcCopyText(this.profileId());
  }

  money(amounts: SupplierProfileOverview['counts']['openBalance'] | undefined): string {
    return formatCurrencyAmounts(amounts);
  }

  recomputeTrust(): void {
    const id = this.profileId();

    if (!id || this.trustRefreshing()) return;

    this.trustRefreshing.set(true);
    this.profilesService.recomputeTrustScore(id).subscribe({
      next: (detail) => {
        this.trust.set(detail);
        this.trustRefreshing.set(false);
        this.loadOverview(id);
      },
      error: () => this.trustRefreshing.set(false),
    });
  }

  private loadAll(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.profilesService.getById(id).subscribe({
      next: (profile) => {
        this.profile.set(profile);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set($localize`:@@featureProfileDetail-notFound:The profile could not be loaded.`);
      },
    });
    this.loadOverview(id);
    this.loadTrust(id);
    this.loadSpend(id);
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
        this.trust.set(detail);
        this.trustLoading.set(false);
      },
      error: () => {
        this.trust.set(null);
        this.trustLoading.set(false);
      },
    });
  }

  private loadSpend(id: string): void {
    this.spendLoading.set(true);
    this.invoicesService
      .getSummary({ supplierId: id, from: monthsAgoIso(11), to: todayIso(), groupBy: 'month' })
      .subscribe({
        next: (summary) => {
          this.spendChart.set(
            accountingSeriesChart(
              'bar',
              summary.series.map((point) => accountingMonthLabel(point.period)),
              [{ name: this.spendTitle, data: summary.series.map((point) => point.totalGross) }],
              { money: true, currency: summary.currency, colors: ['var(--bs-danger)'] },
            ),
          );
          this.spendLoading.set(false);
        },
        error: () => {
          this.spendChart.set(null);
          this.spendLoading.set(false);
        },
      });
  }
}
