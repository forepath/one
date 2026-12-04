import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { FpcTabComponent, FpcTabGroupComponent } from '@forepath/shared/frontend/ui-components';

export type VehiclesSection = 'overview' | 'logbook' | 'fuel' | 'maintenance' | 'drivers' | 'accidents' | 'statistics';

export const VEHICLES_SECTION_LINKS: Record<VehiclesSection, string> = {
  overview: '/administration/vehicles',
  logbook: '/administration/vehicles/logbook',
  fuel: '/administration/vehicles/fuel',
  maintenance: '/administration/vehicles/maintenance',
  drivers: '/administration/vehicles/drivers',
  accidents: '/administration/vehicles/accidents',
  statistics: '/administration/vehicles/statistics',
};

/** Section tabs of the fleet pages. */
@Component({
  selector: 'framework-vehicles-nav',
  standalone: true,
  imports: [FpcTabGroupComponent, FpcTabComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-tab-group
      class="flex-shrink-0"
      [activeId]="active()"
      (activeIdChange)="navigate($event)"
      i18n-ariaLabel="@@featureVehiclesNav-aria"
      ariaLabel="Fleet sections"
      data-testid="vehicles-nav"
    >
      <fpc-tab id="overview" icon="truck" i18n-label="@@featureVehiclesNav-overview" label="Vehicles" />
      <fpc-tab id="logbook" icon="journal-text" i18n-label="@@featureVehiclesNav-logbook" label="Logbook" />
      <fpc-tab id="fuel" icon="fuel-pump" i18n-label="@@featureVehiclesNav-fuel" label="Fuel and charging" />
      <fpc-tab id="maintenance" icon="wrench" i18n-label="@@featureVehiclesNav-maintenance" label="Maintenance" />
      <fpc-tab id="drivers" icon="person-vcard" i18n-label="@@featureVehiclesNav-drivers" label="Drivers" />
      <fpc-tab id="accidents" icon="cone-striped" i18n-label="@@featureVehiclesNav-accidents" label="Accidents" />
      <fpc-tab id="statistics" icon="bar-chart-line" i18n-label="@@featureVehiclesNav-statistics" label="Statistics" />
    </fpc-tab-group>
  `,
})
export class VehiclesNavComponent {
  readonly active = input.required<VehiclesSection>();

  private readonly router = inject(Router);

  navigate(id: string | null): void {
    const section = id as VehiclesSection | null;

    if (section && section !== this.active() && VEHICLES_SECTION_LINKS[section]) {
      void this.router.navigateByUrl(VEHICLES_SECTION_LINKS[section]);
    }
  }
}
