import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { type FpcSectionTab, FpcSectionTabsComponent } from '@forepath/shared/frontend/ui-components';

export type VehiclesSection = 'overview' | 'logbook' | 'fuel' | 'maintenance' | 'drivers' | 'accidents' | 'statistics';

/** Section tabs of the fleet pages. */
@Component({
  selector: 'framework-vehicles-nav',
  standalone: true,
  imports: [FpcSectionTabsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vehicles-nav.component.html',
})
export class VehiclesNavComponent {
  readonly active = input.required<VehiclesSection>();

  protected readonly tabs: readonly FpcSectionTab[] = [
    {
      id: 'overview',
      label: $localize`:@@featureVehiclesNav-overview:Vehicles`,
      link: '/administration/vehicles',
      icon: 'truck',
    },
    {
      id: 'logbook',
      label: $localize`:@@featureVehiclesNav-logbook:Logbook`,
      link: '/administration/vehicles/logbook',
      icon: 'journal-text',
    },
    {
      id: 'fuel',
      label: $localize`:@@featureVehiclesNav-fuel:Fuel and charging`,
      link: '/administration/vehicles/fuel',
      icon: 'fuel-pump',
    },
    {
      id: 'maintenance',
      label: $localize`:@@featureVehiclesNav-maintenance:Maintenance`,
      link: '/administration/vehicles/maintenance',
      icon: 'wrench',
    },
    {
      id: 'drivers',
      label: $localize`:@@featureVehiclesNav-drivers:Drivers`,
      link: '/administration/vehicles/drivers',
      icon: 'person-vcard',
    },
    {
      id: 'accidents',
      label: $localize`:@@featureVehiclesNav-accidents:Accidents`,
      link: '/administration/vehicles/accidents',
      icon: 'cone-striped',
    },
    {
      id: 'statistics',
      label: $localize`:@@featureVehiclesNav-statistics:Statistics`,
      link: '/administration/vehicles/statistics',
      icon: 'bar-chart-line',
    },
  ];
}
