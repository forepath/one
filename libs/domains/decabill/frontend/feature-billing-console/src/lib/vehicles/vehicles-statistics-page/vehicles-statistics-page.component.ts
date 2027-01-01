import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  BillingCapabilitiesFacade,
  billingTenantDisplayName,
  type VehicleStatistics,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateRange, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcDataTableComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueListComponent,
  FpcListToolbarComponent,
  fpcListQueryState,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  type FpcKeyValueItem,
  type FpcTableColumn,
  FpcEmptyStateComponent,
} from '@forepath/shared/frontend/ui-components';
import { ThemeService } from '@forepath/shared/frontend/util-theme';

import { CostCenterChartComponent } from '../../cost-centers/cost-center-chart/cost-center-chart.component';
import { FxNoticeComponent } from '../../shared/fx-notice/fx-notice.component';
import { VehicleSelectComponent } from '../vehicle-select/vehicle-select.component';
import { VehiclesNavComponent } from '../vehicles-nav/vehicles-nav.component';
import { VehiclesSummaryComponent } from '../vehicles-summary/vehicles-summary.component';
import { VehiclesTenantSwitchComponent } from '../vehicles-tenant-switch/vehicles-tenant-switch.component';
import {
  emptyVehicleResource,
  energyTypeLabel,
  formatDuration,
  formatKm,
  formatVehicleNumber,
  formatVehiclePercent,
  VEHICLES_ALL_TENANTS,
  vehicleCostChart,
  vehicleDistanceChart,
  vehicleToday,
  vehicleTripTypeChart,
  vehicleYearStart,
} from '../vehicles-ui';

type ByVehicleRow = VehicleStatistics['byVehicle'][number] & { id: string };
type ByTenantRow = NonNullable<VehicleStatistics['byTenant']>[number] & { id: string };

/**
 * Fleet statistics of a period (all vehicles or one): kilometres by trip type and month, private share (logbook
 * method), costs per month and per kilometre, energy and consumption, accidents, per vehicle and per tenant.
 */
@Component({
  selector: 'framework-vehicles-statistics-page',
  standalone: true,
  imports: [
    FpcEmptyStateComponent,
    CommonModule,
    FormsModule,
    CostCenterChartComponent,
    FpcAlertComponent,
    FpcDataTableComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueListComponent,
    FpcListToolbarComponent,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FxNoticeComponent,
    VehicleSelectComponent,
    VehiclesNavComponent,
    VehiclesSummaryComponent,
    VehiclesTenantSwitchComponent,
  ],
  templateUrl: './vehicles-statistics-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './vehicles-statistics-page.component.scss',
})
export class VehiclesStatisticsPageComponent implements OnInit {
  private readonly facade = inject(VehiclesFacade);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly router = inject(Router);
  private readonly theme = inject(ThemeService);

  /** Stable main title of the fleet section (the tabs name the page). */
  readonly pageTitle = $localize`:@@featureVehicles-title:Fleet`;
  readonly filtersPanelTitle = $localize`:@@featureVehiclesStatistics-filters:Filters`;
  readonly kpiTitle = $localize`:@@featureVehiclesStatistics-kpis:Key figures`;
  readonly distanceTitle = $localize`:@@featureVehiclesStatistics-chartDistance:Kilometres per month`;
  readonly costTitle = $localize`:@@featureVehiclesStatistics-chartCost:Costs per month`;
  readonly tripTypeTitle = $localize`:@@featureVehiclesStatistics-chartTripTypes:Kilometres by trip type`;
  readonly byVehicleTitle = $localize`:@@featureVehiclesStatistics-byVehicle:Per vehicle`;
  readonly byTenantTitle = $localize`:@@featureVehiclesStatistics-byTenant:Per tenant`;
  readonly noDataLabel = $localize`:@@featureVehiclesStatistics-noData:No trips or costs in the selected period.`;

  readonly filtersCollapsed = signal(true);
  readonly fromDate = signal(vehicleYearStart());
  readonly toDate = signal(vehicleToday());
  readonly vehicleId = signal('');
  readonly filterState = fpcListQueryState({
    filters: { from: this.fromDate, to: this.toDate, vehicleId: this.vehicleId },
    open: computed(() => !this.filtersCollapsed()),
    changed: () => this.onApply(),
    defaults: () => ({ from: vehicleYearStart(), to: vehicleToday(), vehicleId: '' }),
  });
  readonly activeFilterCount = computed(() => {
    const f = this.filterState.applied();

    return (f.from !== vehicleYearStart() || f.to !== vehicleToday() ? 1 : 0) + (f.vehicleId ? 1 : 0);
  });
  readonly scopeLabel = computed(() => formatBillingDateRange(this.fromDate(), this.toDate(), ''));

  readonly statistics = toSignal(this.facade.statistics$, {
    initialValue: emptyVehicleResource<VehicleStatistics>(),
  });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly aggregate = computed(() => this.viewTenantId() === VEHICLES_ALL_TENANTS);
  readonly loading = computed(() => this.statistics().loading);
  readonly currency = computed(() => this.statistics().data?.currency ?? null);

  readonly distanceChart = computed(() => vehicleDistanceChart(this.statistics().data));
  readonly costChart = computed(() => vehicleCostChart(this.statistics().data));
  readonly tripTypeChart = computed(() => vehicleTripTypeChart(this.statistics().data, this.theme.isDarkMode()));

  readonly kpiItems = computed<FpcKeyValueItem[]>(() => {
    const stats = this.statistics().data;
    const k = stats?.kpis;

    if (!k) return [];

    const money = (value: number | null | undefined) =>
      value === null || value === undefined ? '-' : formatBillingMoney(value, stats?.currency);
    const energy = Object.entries(k.energyQuantity ?? {})
      .filter(([, quantity]) => quantity > 0)
      .map(([type, quantity]) => {
        const average = k.averageConsumption?.[type];
        const consumption =
          average === null || average === undefined ? '' : ` (${formatVehicleNumber(average, 2)} / 100 km)`;

        return `${energyTypeLabel(type)} ${formatVehicleNumber(quantity, 1)}${consumption}`;
      })
      .join(', ');

    return [
      {
        key: 'distance',
        label: $localize`:@@featureVehiclesStatistics-distance:Distance`,
        value: formatKm(k.distanceKm),
        hint: `${$localize`:@@featureVehiclesStatistics-trips:Trips`}: ${k.trips}, ${formatDuration(k.drivingMinutes)}`,
      },
      {
        key: 'business',
        label: $localize`:@@featureVehiclesStatistics-business:Business`,
        value: formatKm(k.businessKm),
      },
      {
        key: 'private',
        label: $localize`:@@featureVehiclesStatistics-private:Private`,
        value: formatKm(k.privateKm),
        hint: `${$localize`:@@featureVehiclesStatistics-privateShare:Private share`}: ${formatVehiclePercent(k.privateSharePercent)}`,
      },
      {
        key: 'commute',
        label: $localize`:@@featureVehiclesStatistics-commute:Home to work`,
        value: formatKm(k.commuteKm),
      },
      {
        key: 'cost',
        label: $localize`:@@featureVehiclesStatistics-totalCost:Total costs (net)`,
        value: money(k.totalCostNet),
        hint: `${$localize`:@@featureVehiclesStatistics-fuelCost:Fuel and charging`}: ${money(k.fuelCostNet)}, ${$localize`:@@featureVehiclesStatistics-supplierCost:Supplier invoices`}: ${money(k.supplierCostNet)}`,
      },
      ...(k.driverTimeCostNet === null || k.driverTimeCostNet === undefined
        ? []
        : [
            {
              key: 'driverTime',
              label: $localize`:@@featureVehiclesStatistics-driverTime:Driver time (internal)`,
              value: money(k.driverTimeCostNet),
              hint: $localize`:@@featureVehiclesStatistics-driverTimeHint:Business driving time at the drivers' internal cost rates. Calculated, not part of the total costs.`,
            },
          ]),
      ...(k.driverTimeUnvaluedMinutes === null || k.driverTimeUnvaluedMinutes === undefined
        ? []
        : [
            {
              key: 'driverTimeUnvalued',
              label: $localize`:@@featureVehiclesStatistics-driverTimeUnvalued:Driver time without a rate`,
              value: formatDuration(k.driverTimeUnvaluedMinutes),
            },
          ]),
      {
        key: 'costPerKm',
        label: $localize`:@@featureVehiclesStatistics-costPerKm:Cost per km`,
        value: money(k.costPerKm),
      },
      {
        key: 'energy',
        label: $localize`:@@featureVehiclesStatistics-energy:Energy`,
        value: energy || '-',
      },
      {
        key: 'billed',
        label: $localize`:@@featureVehiclesStatistics-billedTravel:Travel billed (net)`,
        value: money(k.billedTravelNet),
      },
      {
        key: 'accidents',
        label: $localize`:@@featureVehiclesStatistics-accidents:Accidents`,
        value: String(k.accidents),
        hint: `${$localize`:@@featureVehiclesStatistics-accidentCost:Own cost`}: ${money(k.accidentNetCost)}`,
      },
    ];
  });

  readonly byVehicleRows = computed<ByVehicleRow[]>(() =>
    [...(this.statistics().data?.byVehicle ?? [])]
      .sort((a, b) => b.distanceKm - a.distanceKm)
      .map((row) => ({ ...row, id: row.vehicleId })),
  );
  readonly byTenantRows = computed<ByTenantRow[]>(() =>
    (this.statistics().data?.byTenant ?? []).map((row) => ({ ...row, id: row.tenantId })),
  );

  readonly byVehicleColumns: FpcTableColumn<ByVehicleRow>[] = [
    {
      id: 'vehicle',
      label: $localize`:@@featureVehiclesStatistics-colVehicle:Vehicle`,
      value: (row) => row.licensePlate,
      mono: true,
      required: true,
      priority: 1,
    },
    {
      id: 'distance',
      label: $localize`:@@featureVehiclesStatistics-colDistance:Distance`,
      value: (row) => formatKm(row.distanceKm),
      align: 'end',
      priority: 1,
    },
    {
      id: 'private',
      label: $localize`:@@featureVehiclesStatistics-colPrivate:Private share`,
      value: (row) => formatVehiclePercent(row.privateSharePercent),
      align: 'end',
      priority: 1,
    },
    {
      id: 'cost',
      label: $localize`:@@featureVehiclesStatistics-colCost:Costs (net)`,
      value: (row) => formatBillingMoney(row.costNet, this.currency()),
      align: 'end',
      priority: 2,
    },
    {
      id: 'costPerKm',
      label: $localize`:@@featureVehiclesStatistics-colCostPerKm:Per km`,
      value: (row) => (row.costPerKm === null ? '-' : formatBillingMoney(row.costPerKm, this.currency())),
      align: 'end',
      priority: 2,
    },
    {
      id: 'tenant',
      label: $localize`:@@featureVehiclesStatistics-colTenant:Tenant`,
      value: (row) => billingTenantDisplayName(row.tenantId),
      priority: 3,
      hidden: true,
    },
  ];

  readonly byTenantColumns: FpcTableColumn<ByTenantRow>[] = [
    {
      id: 'tenant',
      label: $localize`:@@featureVehiclesStatistics-colTenant:Tenant`,
      value: (row) => billingTenantDisplayName(row.tenantId),
      required: true,
      priority: 1,
    },
    {
      id: 'vehicles',
      label: $localize`:@@featureVehiclesStatistics-colVehicles:Vehicles`,
      value: (row) => String(row.vehicles),
      align: 'end',
      priority: 2,
    },
    {
      id: 'distance',
      label: $localize`:@@featureVehiclesStatistics-colDistance:Distance`,
      value: (row) => formatKm(row.distanceKm),
      align: 'end',
      priority: 1,
    },
    {
      id: 'cost',
      label: $localize`:@@featureVehiclesStatistics-colCost:Costs (net)`,
      value: (row) => formatBillingMoney(row.costNet, this.currency()),
      align: 'end',
      priority: 1,
    },
  ];

  ngOnInit(): void {
    this.capabilities.loadCapabilities();
    this.load();
  }

  load(): void {
    this.facade.load({
      key: 'statistics',
      params: { from: this.fromDate(), to: this.toDate(), vehicleId: this.vehicleId() || undefined },
    });
  }

  onApply(): void {
    this.filtersCollapsed.set(true);
    this.load();
  }

  onReset(): void {
    this.fromDate.set(vehicleYearStart());
    this.toDate.set(vehicleToday());
    this.vehicleId.set('');
    this.onApply();
  }

  openVehicle(row: ByVehicleRow): void {
    void this.router.navigate(['/administration/vehicles', row.vehicleId]);
  }
}
