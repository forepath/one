import { Injectable } from '@nestjs/common';

import { VEHICLE_STATUSES } from '../../vehicles/constants/vehicle.constants';
import { VehiclesService } from '../../vehicles/services/vehicles.service';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class VehiclesMetrics implements MetricsCollector {
  readonly area = 'vehicles';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly vehiclesService: VehiclesService,
  ) {}

  async collect(tenantId: string): Promise<void> {
    const scope = { tenantFilter: tenantId, requestTenantId: tenantId, global: false };
    const labels = { tenant_id: tenantId };

    this.gauges.setStates(
      'decabill.vehicles',
      tenantId,
      VEHICLE_STATUSES,
      await this.vehiclesService.countByStatus(scope),
    );

    const summary = await this.vehiclesService.summary(scope);

    this.gauges.set('decabill.vehicles.maintenance_due', summary.maintenanceDue, labels);
    this.gauges.set('decabill.vehicles.maintenance_overdue', summary.maintenanceOverdue, labels);
    this.gauges.set('decabill.vehicles.accidents_open', summary.openAccidents, labels);
    this.gauges.set('decabill.vehicles.trips_incomplete', summary.incompleteTrips, labels);
    this.gauges.set('decabill.vehicles.travel_unbilled', summary.unbilledTravelTrips, labels);
  }
}
