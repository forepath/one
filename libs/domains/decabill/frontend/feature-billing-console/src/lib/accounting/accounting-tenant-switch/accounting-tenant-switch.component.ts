import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AccountingFacade, BillingCapabilitiesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { ALL_TENANTS, AreaTenantSwitchComponent } from '@forepath/decabill/frontend/feature-tenant-switch';

/** Id of the "All tenants" option (`viewTenantId=all`). */
export const ACCOUNTING_ALL_TENANTS = ALL_TENANTS;

/** Tenant switch of the accounting pages. Accounting has its own right for this. */
@Component({
  selector: 'framework-accounting-tenant-switch',
  standalone: true,
  imports: [AreaTenantSwitchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-inline-flex min-w-0 mw-100' },
  templateUrl: './accounting-tenant-switch.component.html',
})
export class AccountingTenantSwitchComponent {
  protected readonly facade = inject(AccountingFacade);
  protected readonly allowed = toSignal(inject(BillingCapabilitiesFacade).accountingGlobalAccess$, {
    initialValue: false,
  });
}
