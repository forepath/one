import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CostCentersFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { ALL_TENANTS, AreaTenantSwitchComponent } from '@forepath/decabill/frontend/feature-tenant-switch';

/** Id of the "All tenants" option (`viewTenantId=all`). */
export const COST_CENTERS_ALL_TENANTS = ALL_TENANTS;

/** Tenant switch of the cost accounting pages. */
@Component({
  selector: 'framework-cost-centers-tenant-switch',
  standalone: true,
  imports: [AreaTenantSwitchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-inline-flex min-w-0 mw-100' },
  templateUrl: './cost-centers-tenant-switch.component.html',
})
export class CostCentersTenantSwitchComponent {
  protected readonly facade = inject(CostCentersFacade);
}
