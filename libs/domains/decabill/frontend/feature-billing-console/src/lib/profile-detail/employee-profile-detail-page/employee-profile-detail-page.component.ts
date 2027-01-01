import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AdminEmployeeProfilesService,
  type AdminEmployeeProfileDetail,
  type EmployeeProfileOverview,
  type ProfileTrustScoreDetail,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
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
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  fpcCopyText,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';

import { accountingMonthLabel, accountingSeriesChart } from '../../accounting/accounting-ui';
import { CostCenterChartComponent } from '../../cost-centers/cost-center-chart/cost-center-chart.component';
import { LinkedDocumentsComponent } from '../../documents/linked-documents/linked-documents.component';
import { VehicleAccidentsListComponent } from '../../vehicles/vehicle-accidents-list/vehicle-accidents-list.component';
import { VehicleFuelListComponent } from '../../vehicles/vehicle-fuel-list/vehicle-fuel-list.component';
import { VehicleTripsListComponent } from '../../vehicles/vehicle-trips-list/vehicle-trips-list.component';
import { EmployeeLendingsComponent } from '../employee-lendings/employee-lendings.component';
import { EmployeeLicenceChecksComponent } from '../employee-licence-checks/employee-licence-checks.component';
import { EmployeeTimeEntriesComponent } from '../employee-time-entries/employee-time-entries.component';
import { ProfileAccountActionsComponent } from '../profile-account-actions/profile-account-actions.component';
import { ProfileAccountPanelComponent } from '../profile-account-panel/profile-account-panel.component';
import { PROFILE_DETAIL_HOST, parseProfileTab, type ProfileHostAction } from '../profile-detail-host';
import { formatCurrencyAmounts, formatMinutes, profileDisplayName } from '../profile-detail.util';
import { profileTrustBadgeColor, profileTrustLevelLabel } from '../profile-trust-labels';
import { ProfileTrustPanelComponent } from '../profile-trust-panel/profile-trust-panel.component';

export const EMPLOYEE_PROFILE_TABS = [
  'overview',
  'time',
  'trips',
  'fuel',
  'accidents',
  'licences',
  'lendings',
  'documents',
] as const;
export type EmployeeProfileTab = (typeof EMPLOYEE_PROFILE_TABS)[number];

const LIST_ROOT = '/administration/employee-profiles';

/**
 * Administration → Employees → one employee (admin only): master data, internal rate, trust score, the account
 * (admin or manager) and what it did: time entries, logbook trips, fuel, accidents, licence checks, lendings.
 */
@Component({
  selector: 'framework-employee-profile-detail-page',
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
    CostCenterChartComponent,
    LinkedDocumentsComponent,
    EmployeeLendingsComponent,
    EmployeeLicenceChecksComponent,
    VehicleAccidentsListComponent,
    VehicleFuelListComponent,
    VehicleTripsListComponent,
    EmployeeTimeEntriesComponent,
    ProfileAccountActionsComponent,
    ProfileAccountPanelComponent,
    ProfileTrustPanelComponent,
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
  private readonly profilesService = inject(AdminEmployeeProfilesService);

  readonly listRoot = LIST_ROOT;
  readonly tabs = EMPLOYEE_PROFILE_TABS;
  private readonly params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  readonly profileId = computed(() => this.params().get('profileId') ?? '');
  readonly activeTab = computed(() => parseProfileTab(this.params().get('tab'), EMPLOYEE_PROFILE_TABS));

  readonly profile = signal<AdminEmployeeProfileDetail | null>(null);
  readonly overview = signal<EmployeeProfileOverview | null>(null);
  readonly trust = signal<ProfileTrustScoreDetail | null>(null);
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
  readonly trustLevelLabel = computed(() => profileTrustLevelLabel(this.trustLevel()));
  readonly trustBadgeColor = computed(() => profileTrustBadgeColor(this.trustLevel()));
  readonly userId = computed(() => this.profile()?.userId ?? '');

  readonly hoursChart = computed(() => {
    const months = this.overview()?.counts.monthlyHours ?? [];

    return accountingSeriesChart(
      'bar',
      months.map((entry) => accountingMonthLabel(entry.month)),
      [{ name: this.hoursTitle, data: months.map((entry) => Math.round((entry.minutes / 60) * 10) / 10) }],
      { colors: ['var(--bs-primary)'] },
    );
  });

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

  tabLabel(tab: EmployeeProfileTab): string {
    switch (tab) {
      case 'overview':
        return $localize`:@@featureProfileDetail-tabOverview:Overview`;
      case 'time':
        return $localize`:@@featureProfileDetail-tabTime:Time entries`;
      case 'trips':
        return $localize`:@@featureProfileDetail-tabTrips:Trips`;
      case 'fuel':
        return $localize`:@@featureProfileDetail-tabFuel:Fuel`;
      case 'accidents':
        return $localize`:@@featureProfileDetail-tabAccidents:Accidents`;
      case 'licences':
        return $localize`:@@featureProfileDetail-tabLicences:Licence checks`;
      case 'lendings':
        return $localize`:@@featureProfileDetail-tabLendings:Lendings`;
      case 'documents':
        return $localize`:@@featureProfileDetail-tabDocuments:Documents`;
    }
  }

  onTabChange(tab: string | null): void {
    void this.router.navigate([LIST_ROOT, this.profileId(), parseProfileTab(tab, EMPLOYEE_PROFILE_TABS)]);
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
    this.profilesService.recomputeTrustScore(id).subscribe({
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
}
