import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  AdminVehiclesService,
  BillingCapabilitiesFacade,
  billingTenantDisplayName,
  type Vehicle,
  type VehiclePage,
  type VehicleTrip,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  formatBillingDate,
  formatBillingDateTime,
  formatBillingMoney,
} from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';
import { firstValueFrom, map } from 'rxjs';

import { billingDownloadErrorMessage } from '../../shared/download-error';
import { VehicleAccidentsListComponent } from '../vehicle-accidents-list/vehicle-accidents-list.component';
import { VehicleAttachmentsComponent } from '../vehicle-attachments/vehicle-attachments.component';
import { VehicleFormComponent } from '../vehicle-form/vehicle-form.component';
import { VehicleFuelListComponent } from '../vehicle-fuel-list/vehicle-fuel-list.component';
import { type VehicleMapMarker, vehicleMapPoint, vehicleTripRoute } from '../vehicle-geo';
import { VehicleMaintenanceListComponent } from '../vehicle-maintenance-list/vehicle-maintenance-list.component';
import { VehicleMapComponent } from '../vehicle-map/vehicle-map.component';
import { VehicleTripsListComponent } from '../vehicle-trips-list/vehicle-trips-list.component';
import { VehiclesNavComponent } from '../vehicles-nav/vehicles-nav.component';
import { VehiclesSummaryComponent } from '../vehicles-summary/vehicles-summary.component';
import { VehiclesTenantSwitchComponent } from '../vehicles-tenant-switch/vehicles-tenant-switch.component';
import {
  emptyVehicleResource,
  formatKm,
  formatVehicleNumber,
  fromLocalInput,
  toLocalInput,
  tripPeriodLabel,
  tripTypeBadge,
  vehicleFuelTypeLabel,
  vehicleMutationSuccessMessage,
  vehicleOwnershipLabel,
  VEHICLES_ALL_TENANTS,
  vehicleStatusBadge,
  vehicleTypeLabel,
} from '../vehicles-ui';

type DetailTab = 'details' | 'logbook' | 'fuel' | 'maintenance' | 'accidents' | 'files';

const TABS: readonly DetailTab[] = ['details', 'logbook', 'fuel', 'maintenance', 'accidents', 'files'];

/**
 * One vehicle: master data, attention badges, map and list of its latest trips; tabs for its logbook, fuel and
 * charging, maintenance, accidents and files. Actions: edit, record an odometer reading, yearly logbook PDF (spooled).
 */
@Component({
  selector: 'framework-vehicle-detail-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    VehicleAccidentsListComponent,
    VehicleAttachmentsComponent,
    VehicleFormComponent,
    VehicleFuelListComponent,
    VehicleMaintenanceListComponent,
    VehicleMapComponent,
    VehicleTripsListComponent,
    VehiclesNavComponent,
    VehiclesSummaryComponent,
    VehiclesTenantSwitchComponent,
  ],
  templateUrl: './vehicle-detail-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './vehicle-detail-page.component.scss',
})
export class VehicleDetailPageComponent {
  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);
  private readonly service = inject(AdminVehiclesService);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly route = inject(ActivatedRoute);

  readonly backLabel = $localize`:@@featureVehicleDetail-back:Back to vehicles`;
  readonly detailsTitle = $localize`:@@featureVehicleDetail-details:Details`;
  readonly mapTitle = $localize`:@@featureVehicleDetail-map:Latest trips`;
  readonly editLabel = $localize`:@@featureVehicles-edit:Edit vehicle`;
  readonly odometerLabel = $localize`:@@featureVehicleDetail-recordOdometer:Record odometer reading`;
  readonly logbookLabel = $localize`:@@featureVehicleDetail-logbookPdf:Logbook (PDF)`;
  readonly makeModel = computed(() =>
    [this.current()?.make, this.current()?.model]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' '),
  );
  readonly upToDateLabel = $localize`:@@featureVehicleDetail-maintenanceUpToDate:Up to date`;
  readonly noOpenAccidentsLabel = $localize`:@@featureVehicleDetail-noOpenAccidents:None open`;
  readonly logbookCompleteLabel = $localize`:@@featureVehicleDetail-logbookComplete:Complete`;

  overdueCount(count: number): string {
    return $localize`:@@featureVehicleDetail-overdueCount:${count}:count: overdue`;
  }

  dueCount(count: number): string {
    return $localize`:@@featureVehicleDetail-dueCount:${count}:count: due soon`;
  }

  openCount(count: number): string {
    return $localize`:@@featureVehicleDetail-openCount:${count}:count: open`;
  }

  incompleteCount(count: number): string {
    return $localize`:@@featureVehicleDetail-incompleteCount:${count}:count: incomplete`;
  }
  readonly vinInvalidLabel = $localize`:@@featureVehicleDetail-vinInvalid:No North American check digit (informational)`;
  readonly tabs = TABS;
  readonly statusBadge = vehicleStatusBadge;
  readonly typeBadge = tripTypeBadge;
  readonly period = tripPeriodLabel;
  readonly km = formatKm;

  readonly vehicleId = toSignal(this.route.paramMap.pipe(map((p) => p.get('vehicleId') ?? '')), { initialValue: '' });
  private readonly detail = toSignal(this.facade.detail$, { initialValue: emptyVehicleResource<Vehicle>() });
  private readonly recentTrips = toSignal(this.facade.recentTrips$, {
    initialValue: emptyVehicleResource<VehiclePage<VehicleTrip>>(),
  });
  readonly current = computed(() => {
    const data = this.detail().data;

    return data && data.id === this.vehicleId() ? data : null;
  });
  readonly loading = computed(() => this.detail().loading && !this.current());
  readonly error = computed(() => this.detail().error);
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly readOnly = computed(() => this.viewTenantId() === VEHICLES_ALL_TENANTS);
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly activeTab = signal<DetailTab>('details');
  readonly trips = computed(() => {
    const page = this.recentTrips().data;

    return (page?.items ?? []).filter((t) => t.vehicleId === this.vehicleId() && !t.voidedAt);
  });
  readonly tripMarkers = computed<VehicleMapMarker[]>(() => {
    const markers: VehicleMapMarker[] = [];

    for (const trip of this.trips()) {
      if (trip.tripType === 'private') continue;

      const start = vehicleMapPoint(trip.startLat, trip.startLon);
      const end = vehicleMapPoint(trip.endLat, trip.endLon);

      if (start) markers.push({ ...start, label: trip.startAddress, kind: 'start' });

      if (end) markers.push({ ...end, label: trip.endAddress, kind: 'end' });
    }

    return markers;
  });
  /** Route of the latest trip with positions. */
  readonly latestRoute = computed(() => {
    const trip = this.trips().find((t) => t.tripType !== 'private' && vehicleTripRoute(t).length > 1);

    return trip ? vehicleTripRoute(trip) : [];
  });

  readonly items = computed<FpcKeyValueItem[]>(() => {
    const v = this.current();

    if (!v) return [];

    const dash = (value: string | number | null | undefined) =>
      value === null || value === undefined || value === '' ? '-' : String(value);

    return [
      {
        key: 'number',
        label: $localize`:@@featureVehicleDetail-number:Vehicle number`,
        value: v.vehicleNumber,
        mono: true,
      },
      { key: 'plate', label: $localize`:@@featureVehicles-plate:Licence plate`, value: v.licensePlate, mono: true },
      {
        key: 'vin',
        label: $localize`:@@featureVehicles-vin:VIN`,
        value: dash(v.vin),
        mono: true,
        hint: v.vinCheckDigitValid === false ? this.vinInvalidLabel : null,
      },
      {
        key: 'type',
        label: $localize`:@@featureVehicles-type:Vehicle type`,
        value: [vehicleTypeLabel(v.type), v.category].filter(Boolean).join(', '),
      },
      {
        key: 'model',
        label: $localize`:@@featureVehicleDetail-model:Make and model`,
        value: dash([v.make, v.model, v.variant].filter(Boolean).join(' ')),
        hint: [v.color, v.modelYear].filter(Boolean).join(', ') || null,
      },
      {
        key: 'fuel',
        label: $localize`:@@featureVehicles-fuelType:Fuel / drive`,
        value: vehicleFuelTypeLabel(v.fuelType),
        hint:
          [
            v.tankCapacityL !== null ? `${formatVehicleNumber(v.tankCapacityL, 1)} l` : null,
            v.batteryCapacityKwh !== null ? `${formatVehicleNumber(v.batteryCapacityKwh, 1)} kWh` : null,
            v.co2GKm !== null ? `${v.co2GKm} g/km CO2` : null,
          ]
            .filter(Boolean)
            .join(', ') || null,
      },
      {
        key: 'registration',
        label: $localize`:@@featureVehicles-firstRegistration:First registration`,
        value: formatBillingDate(v.firstRegistrationOn),
      },
      {
        key: 'odometer',
        label: $localize`:@@featureVehicleDetail-odometer:Odometer`,
        value: formatKm(v.odometerKm),
        hint: v.odometerReadAt ? formatBillingDateTime(v.odometerReadAt) : null,
      },
      { key: 'maintenanceState', label: $localize`:@@featureVehicleDetail-rowMaintenance:Maintenance` },
      { key: 'accidentState', label: $localize`:@@featureVehicleDetail-rowAccidents:Accidents` },
      { key: 'logbookState', label: $localize`:@@featureVehicleDetail-rowLogbook:Logbook` },
      {
        key: 'ownership',
        label: $localize`:@@featureVehicles-ownership:Ownership`,
        value: vehicleOwnershipLabel(v.ownership),
        hint:
          [v.acquiredOn ? formatBillingDate(v.acquiredOn) : null, v.disposedOn ? formatBillingDate(v.disposedOn) : null]
            .filter(Boolean)
            .join(' - ') || null,
      },
      {
        key: 'listPrice',
        label: $localize`:@@featureVehicles-listPrice:Gross list price`,
        value: v.listPriceGross === null ? '-' : formatBillingMoney(v.listPriceGross, v.currency),
      },
      {
        key: 'driver',
        label: $localize`:@@featureVehicleDetail-defaultDriver:Default driver`,
        value: dash(v.defaultDriverName),
      },
      {
        key: 'costCenter',
        label: $localize`:@@featureVehiclesFuel-costCenter:Cost center`,
        value: dash(v.costCenterNumber),
        mono: true,
      },
      {
        key: 'asset',
        label: $localize`:@@featureVehicles-fixedAsset:Fixed asset`,
        value: dash(v.fixedAssetNumber),
        mono: true,
      },
      {
        key: 'warehouse',
        label: $localize`:@@featureVehicles-warehouse:Inventory warehouse`,
        value: dash(v.inventoryWarehouseCode),
        mono: true,
      },
      {
        key: 'insurance',
        label: $localize`:@@featureVehicles-insurer:Insurer`,
        value: dash(v.insurer),
        hint: v.insurancePolicyNumber,
      },
      {
        key: 'account',
        label: $localize`:@@featureVehicles-expenseAccount:Expense account`,
        value: dash(v.expenseAccountNumber),
        mono: true,
      },
      {
        key: 'tenant',
        label: $localize`:@@featureVehicles-colTenant:Tenant`,
        value: billingTenantDisplayName(v.tenantId),
      },
      { key: 'notes', label: $localize`:@@featureVehiclesFuel-notes:Notes`, value: dash(v.notes) },
    ];
  });

  // ---- Dialogs ----

  readonly formOpen = signal(false);
  readonly odometerOpen = signal(false);
  odometerKm: string | number = '';
  odometerAt = '';
  private odometerSubmitted = false;
  readonly logbookOpen = signal(false);
  logbookYear: string | number = new Date().getFullYear();
  readonly downloading = signal(false);
  readonly downloadError = signal<string | null>(null);

  constructor() {
    this.capabilities.loadCapabilities();
    this.facade.clearMutation();

    effect(() => {
      const id = this.vehicleId();

      if (id) {
        untracked(() => {
          this.facade.load({ key: 'detail', id });
          this.facade.load({ key: 'recentTrips', vehicleId: id, limit: 20 });
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'recordOdometer' && this.odometerSubmitted) {
        untracked(() => {
          this.notify.success(vehicleMutationSuccessMessage(last.kind));
          this.odometerSubmitted = false;
          this.odometerOpen.set(false);
        });
      }
    });
  }

  tabLabel(tab: DetailTab): string {
    const labels: Record<DetailTab, string> = {
      details: $localize`:@@featureVehicleDetail-tabDetails:Details`,
      logbook: $localize`:@@featureVehicleDetail-tabLogbook:Logbook`,
      fuel: $localize`:@@featureVehicleDetail-tabFuel:Fuel and charging`,
      maintenance: $localize`:@@featureVehicleDetail-tabMaintenance:Maintenance`,
      accidents: $localize`:@@featureVehicleDetail-tabAccidents:Accidents`,
      files: $localize`:@@featureVehicleDetail-tabFiles:Files`,
    };

    return labels[tab];
  }

  tabIcon(tab: DetailTab): string {
    const icons: Record<DetailTab, string> = {
      details: 'info-circle',
      logbook: 'journal-text',
      fuel: 'fuel-pump',
      maintenance: 'wrench',
      accidents: 'cone-striped',
      files: 'images',
    };

    return icons[tab];
  }

  onTabChange(id: string | null): void {
    if (id && (TABS as readonly string[]).includes(id)) this.activeTab.set(id as DetailTab);
  }

  openOdometer(): void {
    this.facade.clearMutation();
    this.odometerKm = this.current()?.odometerKm ?? '';
    this.odometerAt = toLocalInput(new Date());
    this.odometerSubmitted = false;
    this.odometerOpen.set(true);
  }

  odometerValid(): boolean {
    const value = numberInputValue(this.odometerKm);
    const current = this.current()?.odometerKm ?? 0;

    return value !== null && value > current;
  }

  submitOdometer(): void {
    const id = this.vehicleId();
    const value = numberInputValue(this.odometerKm);

    if (!id || value === null || !this.odometerValid()) return;

    this.odometerSubmitted = true;
    this.facade.mutate({
      kind: 'recordOdometer',
      id,
      dto: { odometerKm: value, readAt: fromLocalInput(this.odometerAt) },
    });
  }

  openLogbook(): void {
    this.downloadError.set(null);
    this.logbookYear = new Date().getFullYear();
    this.logbookOpen.set(true);
  }

  async downloadLogbook(): Promise<void> {
    const vehicle = this.current();
    const year = numberInputValue(this.logbookYear);

    if (!vehicle || year === null) return;

    this.downloadError.set(null);
    this.downloading.set(true);

    try {
      const blob = await firstValueFrom(
        this.service.downloadLogbook(vehicle.id, year, this.viewTenantId() ?? undefined),
      );

      saveFile(blob, `logbook-${vehicle.licensePlate.replace(/\s+/g, '-')}-${year}.pdf`);
      this.logbookOpen.set(false);
    } catch (error) {
      this.downloadError.set(billingDownloadErrorMessage(error));
    } finally {
      this.downloading.set(false);
    }
  }
}
