import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { VehiclesFacade, type VehicleSummary } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcSummaryBarComponent, FpcSummaryCardComponent } from '@forepath/shared/frontend/ui-components';

import { emptyVehicleResource, formatKm } from './vehicles-ui';

/**
 * Key figures of the fleet (viewed tenant) below the section tabs of every fleet page: vehicles, kilometres this
 * month, maintenance due / overdue, incomplete trips, driver licence checks due and open accidents.
 */
@Component({
  selector: 'framework-vehicles-summary',
  standalone: true,
  imports: [FpcSummaryBarComponent, FpcSummaryCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-summary-bar [columns]="6" data-testid="vehicles-summary">
      <fpc-summary-card icon="truck" [label]="vehiclesLabel" [value]="vehicles()" />
      <fpc-summary-card icon="speedometer2" [label]="kmLabel" [value]="km()" />
      <fpc-summary-card
        icon="wrench"
        [label]="maintenanceLabel"
        [tone]="
          (summary()?.maintenanceOverdue ?? 0) > 0
            ? 'danger'
            : (summary()?.maintenanceDue ?? 0) > 0
              ? 'warning'
              : 'default'
        "
        [value]="maintenance()"
      />
      <fpc-summary-card
        icon="exclamation-triangle"
        [label]="incompleteLabel"
        [tone]="(summary()?.incompleteTrips ?? 0) > 0 ? 'warning' : 'default'"
        [value]="count(summary()?.incompleteTrips)"
      />
      <fpc-summary-card
        icon="person-vcard"
        [label]="driversLabel"
        [tone]="(summary()?.driversCheckDue ?? 0) > 0 ? 'warning' : 'default'"
        [value]="count(summary()?.driversCheckDue)"
      />
      <fpc-summary-card
        icon="cone-striped"
        [label]="accidentsLabel"
        [tone]="(summary()?.openAccidents ?? 0) > 0 ? 'danger' : 'default'"
        [value]="count(summary()?.openAccidents)"
      />
    </fpc-summary-bar>
  `,
})
export class VehiclesSummaryComponent implements OnInit {
  private readonly facade = inject(VehiclesFacade);

  readonly vehiclesLabel = $localize`:@@featureVehiclesSummary-vehicles:Active vehicles`;
  readonly kmLabel = $localize`:@@featureVehiclesSummary-km:Kilometres this month`;
  readonly maintenanceLabel = $localize`:@@featureVehiclesSummary-maintenance:Maintenance due / overdue`;
  readonly incompleteLabel = $localize`:@@featureVehiclesSummary-incomplete:Incomplete trips`;
  readonly driversLabel = $localize`:@@featureVehiclesSummary-drivers:Licence checks due`;
  readonly accidentsLabel = $localize`:@@featureVehiclesSummary-accidents:Open accidents`;

  private readonly resource = toSignal(this.facade.summary$, {
    initialValue: emptyVehicleResource<VehicleSummary>(),
  });
  readonly summary = computed(() => this.resource().data);
  readonly vehicles = computed(() => {
    const s = this.summary();

    return s ? `${s.active} / ${s.vehicles}` : '-';
  });
  readonly km = computed(() => formatKm(this.summary()?.kmThisMonth));
  readonly maintenance = computed(() => {
    const s = this.summary();

    return s ? `${s.maintenanceDue} / ${s.maintenanceOverdue}` : '-';
  });

  ngOnInit(): void {
    this.facade.load({ key: 'summary' });
  }

  count(value: number | null | undefined): string {
    return value === null || value === undefined ? '-' : String(value);
  }
}
