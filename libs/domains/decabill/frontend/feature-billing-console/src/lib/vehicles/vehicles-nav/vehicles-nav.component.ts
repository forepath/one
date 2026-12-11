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
  templateUrl: './vehicles-nav.component.html',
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
