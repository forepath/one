import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { VehiclesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { AreaTenantSwitchComponent } from '@forepath/decabill/frontend/feature-tenant-switch';

/** Tenant switch of the fleet pages. */
@Component({
  selector: 'framework-vehicles-tenant-switch',
  standalone: true,
  imports: [AreaTenantSwitchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-inline-flex min-w-0 mw-100' },
  templateUrl: './vehicles-tenant-switch.component.html',
})
export class VehiclesTenantSwitchComponent {
  protected readonly facade = inject(VehiclesFacade);
}
