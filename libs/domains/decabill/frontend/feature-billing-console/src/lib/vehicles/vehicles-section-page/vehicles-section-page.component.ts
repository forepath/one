import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { BillingCapabilitiesFacade, VehiclesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';
import { map } from 'rxjs';

import { VehicleAccidentsListComponent } from '../vehicle-accidents-list/vehicle-accidents-list.component';
import { VehicleDriversListComponent } from '../vehicle-drivers-list/vehicle-drivers-list.component';
import { VehicleFuelListComponent } from '../vehicle-fuel-list/vehicle-fuel-list.component';
import { VehicleMaintenanceListComponent } from '../vehicle-maintenance-list/vehicle-maintenance-list.component';
import { VehicleTripsListComponent } from '../vehicle-trips-list/vehicle-trips-list.component';
import { type VehiclesSection, VehiclesNavComponent } from '../vehicles-nav/vehicles-nav.component';
import { VehiclesSummaryComponent } from '../vehicles-summary/vehicles-summary.component';
import { VehiclesTenantSwitchComponent } from '../vehicles-tenant-switch/vehicles-tenant-switch.component';

type ListSection = Extract<VehiclesSection, 'logbook' | 'fuel' | 'maintenance' | 'drivers' | 'accidents'>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidParam(value: string | null): string | null {
  return value && UUID_PATTERN.test(value) ? value : null;
}

/**
 * One fleet section across all vehicles (route data `section`): logbook, fuel and charging, maintenance, drivers
 * (licence checks) or accidents, below the section tabs and the fleet summary.
 */
@Component({
  selector: 'framework-vehicles-section-page',
  standalone: true,
  imports: [
    FpcPageHeaderComponent,
    VehicleAccidentsListComponent,
    VehicleDriversListComponent,
    VehicleFuelListComponent,
    VehicleMaintenanceListComponent,
    VehicleTripsListComponent,
    VehiclesNavComponent,
    VehiclesSummaryComponent,
    VehiclesTenantSwitchComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './vehicles-section-page.component.scss',
  templateUrl: './vehicles-section-page.component.html',
})
export class VehiclesSectionPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly facade = inject(VehiclesFacade);
  private readonly capabilities = inject(BillingCapabilitiesFacade);

  readonly section = toSignal(
    this.route.data.pipe(map((data) => (data['section'] as ListSection | undefined) ?? 'logbook')),
    { initialValue: (this.route.snapshot.data['section'] as ListSection | undefined) ?? 'logbook' },
  );
  /** Deep-link filters (`vehicleId`, `projectId`, `status`, `accidentId`) from the URL. */
  readonly query = toSignal(
    this.route.queryParamMap.pipe(
      map((params) => ({
        vehicleId: uuidParam(params.get('vehicleId')),
        projectId: uuidParam(params.get('projectId')),
        accidentId: uuidParam(params.get('accidentId')),
        status: ['complete', 'incomplete', 'voided'].includes(params.get('status') ?? '') ? params.get('status') : null,
      })),
    ),
    { initialValue: { vehicleId: null, projectId: null, accidentId: null, status: null } },
  );

  /** Stable main title of the fleet section (the tabs name the page). */
  readonly pageTitle = $localize`:@@featureVehicles-title:Fleet`;

  ngOnInit(): void {
    this.capabilities.loadCapabilities();
    this.facade.clearMutation();
  }
}
