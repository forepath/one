import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type {
  AdminCustomerProfileDetail,
  CustomerProfileOverview,
  CustomerReferenceItem,
  ProfileTrustScore,
} from '@decabill/profiles-api';
import { CUSTOMER_PROFILE_PAGE_ID } from '@decabill/profiles-api';
import { PROFILES_LIVE_AREAS } from '@decabill/profiles-api';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import {
  PAGE_TABS,
  PageTabDirective,
  type PageTabSubject,
  TurnoverChartDirective,
} from '@forepath/decabill/frontend/util-contributor-host';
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
import { liveReload } from '@forepath/shared/frontend/util-live';

import { CustomerReferenceDialogsComponent } from '../../components/customer-reference-dialogs/customer-reference-dialogs.component';
import { CustomerReferencesRegistryComponent } from '../../components/customer-references-registry/customer-references-registry.component';
import { ProfileAccountActionsComponent } from '../../components/profile-account-actions/profile-account-actions.component';
import { ProfileAccountPanelComponent } from '../../components/profile-account-panel/profile-account-panel.component';
import { ProfileTrustPanelComponent } from '../../components/profile-trust-panel/profile-trust-panel.component';
import {
  parseProfileTab,
  PROFILE_DETAIL_HOST,
  type ProfileHostAction,
} from '../../constants/profile-detail-host.tokens';
import { getCustomerTypeLabel, getVatIdValidationStatusLabel } from '../../labels/profile-states.labels';
import { getCustomerTrustLevelLabel } from '../../labels/profile-states.labels';
import { profileTrustBadgeColor } from '../../labels/profile-trust.labels';
import { CustomerDetailsFacade } from '../../state/customer-details/customer-details.facade';
import { formatCurrencyAmounts, profileDisplayName, sortedPageTabs } from '../../utils/profile-detail.utils';

const LIST_ROOT = '/administration/customer-profiles';

/**
 * Administration → Customer profiles → one customer: master data, trust score, the account behind it and every
 * record that belongs to it (subscriptions, invoices, offers, orders, shipments, dunning, projects, documents,
 * references). Edit / custom data / trust / delete reuse the list page's modals (parent route, see
 * {@link PROFILE_DETAIL_HOST}).
 */
@Component({
  selector: 'decabill-customer-profile-detail-page',
  standalone: true,
  imports: [
    RouterLink,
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
    CustomerReferenceDialogsComponent,
    CustomerReferencesRegistryComponent,
    ProfileAccountActionsComponent,
    ProfileAccountPanelComponent,
    ProfileTrustPanelComponent,
    PageTabDirective,
    TurnoverChartDirective,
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
  private readonly details = inject(CustomerDetailsFacade);

  readonly listRoot = LIST_ROOT;
  readonly pageId = CUSTOMER_PROFILE_PAGE_ID;
  readonly tabs = sortedPageTabs([
    { id: 'overview', label: $localize`:@@featureProfileDetail-tabOverview:Overview`, position: 10 },
    { id: 'references', label: $localize`:@@featureProfileDetail-tabReferences:References`, position: 100 },
    ...inject(PAGE_TABS).list(this.pageId),
  ]);
  private readonly tabIds = this.tabs.map(({ id }) => id);
  private readonly params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  readonly profileId = computed(() => this.params().get('profileId') ?? '');
  readonly activeTab = computed(() => parseProfileTab(this.params().get('tab'), this.tabIds));

  readonly profile = signal<AdminCustomerProfileDetail | null>(null);
  readonly overview = signal<CustomerProfileOverview | null>(null);
  readonly trust = signal<ProfileTrustScore | null>(null);
  readonly trustLoading = signal(false);
  readonly trustRefreshing = signal(false);
  readonly loading = signal(false);
  /** Another value loads the figures of the chart again. */
  readonly chartReload = signal(0);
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
    getCustomerTrustLevelLabel(this.overview()?.trust.level ?? this.profile()?.trustLevel),
  );
  readonly trustBadgeColor = computed(() =>
    profileTrustBadgeColor(this.overview()?.trust.level ?? this.profile()?.trustLevel),
  );
  readonly userId = computed(() => this.profile()?.userId ?? this.overview()?.userId ?? '');

  readonly subject = computed<PageTabSubject>(() => ({ userId: this.userId(), name: this.title() }));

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
    const watched = computed(() =>
      this.profileId() ? { area: PROFILES_LIVE_AREAS.customers, id: this.profileId() } : null,
    );

    // Without a sign of loading, because the person is reading
    liveReload(watched, () => this.loadAll(this.profileId(), true));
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

  onTabChange(tab: string | null): void {
    void this.router.navigate([LIST_ROOT, this.profileId(), parseProfileTab(tab, this.tabIds)]);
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
    this.details.recomputeTrustScore(id).subscribe({
      next: (detail) => {
        this.trust.set(detail as ProfileTrustScore);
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

  private loadAll(id: string, isQuiet = false): void {
    this.loading.set(!isQuiet);
    this.error.set(null);
    this.chartReload.update((count) => count + 1);
    this.details.getById(id).subscribe({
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
    this.loadTrust(id, isQuiet);
  }

  private loadOverview(id: string): void {
    this.details.getOverview(id).subscribe({
      next: (overview) => this.overview.set(overview),
      error: () => this.overview.set(null),
    });
  }

  private loadTrust(id: string, isQuiet = false): void {
    this.trustLoading.set(!isQuiet);
    this.details.getTrustScore(id).subscribe({
      next: (detail) => {
        this.trust.set(detail as ProfileTrustScore);
        this.trustLoading.set(false);
      },
      error: () => {
        this.trust.set(null);
        this.trustLoading.set(false);
      },
    });
  }
}
