import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { AdminEmployeeProfileDetail, EmployeeProfileOverview, ProfileTrustScore } from '@decabill/profiles-api';
import { EMPLOYEE_PROFILE_PAGE_ID } from '@decabill/profiles-api';
import { PROFILES_LIVE_AREAS } from '@decabill/profiles-api';
import {
  formatBillingDate,
  formatBillingMoney,
  formatMinutes,
  formatMonth,
} from '@forepath/decabill/frontend/ui-billing-format';
import { PAGE_TABS, PageTabDirective, type PageTabSubject } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { FpcBarChartComponent } from '@forepath/shared/frontend/ui-charts';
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

import { ProfileAccountActionsComponent } from '../../components/profile-account-actions/profile-account-actions.component';
import { ProfileAccountPanelComponent } from '../../components/profile-account-panel/profile-account-panel.component';
import { ProfileTrustPanelComponent } from '../../components/profile-trust-panel/profile-trust-panel.component';
import {
  parseProfileTab,
  PROFILE_DETAIL_HOST,
  type ProfileHostAction,
} from '../../constants/profile-detail-host.tokens';
import { getCustomerTrustLevelLabel } from '../../labels/profile-states.labels';
import { profileTrustBadgeColor } from '../../labels/profile-trust.labels';
import { EmployeeDetailsFacade } from '../../state/employee-details/employee-details.facade';
import { formatCurrencyAmounts, profileDisplayName, sortedPageTabs } from '../../utils/profile-detail.utils';

const LIST_ROOT = '/administration/employee-profiles';

/**
 * Administration → Employees → one employee (admin only): master data, internal rate, trust score, the account
 * (admin or manager) and what it did: time entries, logbook trips, fuel, accidents, licence checks, lendings.
 */
@Component({
  selector: 'decabill-employee-profile-detail-page',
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
    ProfileAccountActionsComponent,
    ProfileAccountPanelComponent,
    ProfileTrustPanelComponent,
    PageTabDirective,
    FpcBarChartComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './employee-profile-detail-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class EmployeeProfileDetailPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject(PROFILE_DETAIL_HOST, { optional: true });
  private readonly details = inject(EmployeeDetailsFacade);

  readonly listRoot = LIST_ROOT;
  readonly pageId = EMPLOYEE_PROFILE_PAGE_ID;
  readonly tabs = sortedPageTabs([
    { id: 'overview', label: $localize`:@@featureProfileDetail-tabOverview:Overview`, position: 10 },
    ...inject(PAGE_TABS).list(this.pageId),
  ]);
  private readonly tabIds = this.tabs.map(({ id }) => id);
  private readonly params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  readonly profileId = computed(() => this.params().get('profileId') ?? '');
  readonly activeTab = computed(() => parseProfileTab(this.params().get('tab'), this.tabIds));

  readonly profile = signal<AdminEmployeeProfileDetail | null>(null);
  readonly overview = signal<EmployeeProfileOverview | null>(null);
  readonly trust = signal<ProfileTrustScore | null>(null);
  readonly trustLoading = signal(false);
  readonly trustRefreshing = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly backLabel = $localize`:@@featureProfileDetail-back:Back to the list`;
  readonly editLabel = $localize`:@@featureProfileDetail-edit:Edit`;
  readonly customDataLabel = $localize`:@@featureProfileDetail-customData:Custom data`;
  readonly revalueLabel = $localize`:@@featureProfileDetail-revalue:Revalue costs`;
  readonly deleteLabel = $localize`:@@featureProfileDetail-delete:Delete`;
  readonly copyIdLabel = $localize`:@@featureProfileDetail-copyId:Copy ID`;
  readonly detailsTitle = $localize`:@@featureProfileDetail-details:Details`;
  readonly trustTitle = $localize`:@@featureProfileDetail-trust:Trust score`;
  readonly recomputeLabel = $localize`:@@featureProfileTrust-recompute:Recompute`;
  readonly accountTitle = $localize`:@@featureProfileDetail-account:Account`;
  readonly hoursTitle = $localize`:@@featureProfileDetail-hours:Recorded hours (last 12 months)`;

  readonly title = computed(() => profileDisplayName(this.profile(), this.profile()?.employeeNumber ?? ''));
  readonly trustLevel = computed(() => this.overview()?.trust.level ?? this.profile()?.trustLevel ?? null);
  readonly trustLevelLabel = computed(() => getCustomerTrustLevelLabel(this.trustLevel()));
  readonly trustBadgeColor = computed(() => profileTrustBadgeColor(this.trustLevel()));
  readonly userId = computed(() => this.profile()?.userId ?? '');

  readonly noHoursText = $localize`:@@featureCostCenters-noChartData:No bookings in the selected period.`;
  private readonly months = computed(() => this.overview()?.counts.monthlyHours ?? []);
  readonly hourMonths = computed(() => this.months().map(({ month }) => formatMonth(month)));
  readonly hourSeries = computed(() => [
    { name: this.hoursTitle, data: this.months().map(({ minutes }) => Math.round(minutes / 6) / 10) },
  ]);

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
        label: $localize`:@@featureProfileDetail-employeeNumber:Employee number`,
        value: p.employeeNumber,
        mono: true,
      },
      { key: 'email', label: $localize`:@@featureProfileDetail-email:Email`, value: p.email || '-' },
      { key: 'phone', label: $localize`:@@featureProfileDetail-phone:Phone`, value: p.phone || '-' },
      { key: 'address', label: $localize`:@@featureProfileDetail-address:Address`, value: address || '-' },
      {
        key: 'rate',
        label: $localize`:@@featureProfileDetail-hourlyRate:Internal hourly rate`,
        value: p.hourlyCostRateNet != null ? formatBillingMoney(p.hourlyCostRateNet, p.hourlyCostRateCurrency) : '-',
      },
      {
        key: 'created',
        label: $localize`:@@featureProfileDetail-created:Created`,
        value: formatBillingDate(p.createdAt),
      },
    ];
  });

  constructor() {
    const watched = computed(() =>
      this.profileId() ? { area: PROFILES_LIVE_AREAS.employees, id: this.profileId() } : null,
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
        if (event.type === 'revalued') {
          this.notify.success($localize`:@@featureProfileDetail-revalued:The hours of the employee were valued again.`);
        }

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

  minutes(value: number | undefined): string {
    return formatMinutes(value);
  }

  money(amounts: EmployeeProfileOverview['counts']['costLast12Months'] | undefined): string {
    return formatCurrencyAmounts(amounts);
  }

  licenceTone(): 'default' | 'success' | 'danger' {
    const check = this.overview()?.counts.latestLicenceCheck;

    if (!check) return 'default';

    const today = new Date().toISOString().slice(0, 10);

    return check.result === 'valid' && check.nextCheckDue >= today ? 'success' : 'danger';
  }

  licenceValue(): string {
    const check = this.overview()?.counts.latestLicenceCheck;

    return check ? formatBillingDate(check.nextCheckDue) : '-';
  }

  recomputeTrust(): void {
    const id = this.profileId();

    if (!id || this.trustRefreshing()) return;

    this.trustRefreshing.set(true);
    this.details.recomputeTrustScore(id).subscribe({
      next: (detail) => {
        this.trust.set(detail);
        this.trustRefreshing.set(false);
        this.loadOverview(id);
      },
      error: () => this.trustRefreshing.set(false),
    });
  }

  onAccountChanged(): void {
    const id = this.profileId();

    this.loadAll(id);
  }

  private loadAll(id: string, isQuiet = false): void {
    this.loading.set(!isQuiet);
    this.error.set(null);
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
        this.trust.set(detail);
        this.trustLoading.set(false);
      },
      error: () => {
        this.trust.set(null);
        this.trustLoading.set(false);
      },
    });
  }
}
