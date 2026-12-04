import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  BillingCapabilitiesFacade,
  billingTenantDisplayName,
  CostCentersFacade,
  resolveBillingTenantDisplayName,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';

import { BillingTenantSwitchComponent, type BillingTenantSwitchOption } from '../shared/tenant-switch.component';

/** Id of the "All tenants" option (`viewTenantId=all`, read-only aggregation). */
export const COST_CENTERS_ALL_TENANTS = 'all';

/**
 * Viewed-tenant switch of the cost accounting pages (page header chip): one option per viewable tenant plus "All
 * tenants". Shown only for tenants with global views (TENANTS_ALLOW_GLOBAL_VIEWS).
 */
@Component({
  selector: 'framework-cost-centers-tenant-switch',
  standalone: true,
  imports: [BillingTenantSwitchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-inline-flex min-w-0 mw-100' },
  template: `
    @if (visible()) {
      <framework-billing-tenant-switch
        [options]="options()"
        [activeId]="activeId()"
        (selectTenant)="select($event)"
        data-testid="cost-centers-tenant-switch"
      />
    }
  `,
})
export class CostCentersTenantSwitchComponent {
  private readonly facade = inject(CostCentersFacade);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  readonly homeTenantId = this.environment.billing?.tenantId?.trim() || 'default';
  private readonly homeLabel = resolveBillingTenantDisplayName(this.environment);
  private readonly homeNote = $localize`:@@featureCostCentersTenantSwitch-home:Home tenant`;
  private readonly allLabel = $localize`:@@featureCostCentersTenantSwitch-all:All tenants`;
  private readonly allNote = $localize`:@@featureCostCentersTenantSwitch-allNote:Read-only aggregation across all tenants`;
  private readonly globalViews = toSignal(this.capabilities.globalViewsAllowed$, { initialValue: false });
  private readonly viewable = toSignal(this.capabilities.viewableTenants$, { initialValue: [] as string[] });
  private readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });

  readonly visible = computed(() => this.globalViews() === true);
  readonly options = computed<BillingTenantSwitchOption[]>(() => {
    const list = this.viewable() ?? [];
    const tenants = list.includes(this.homeTenantId) ? list : [this.homeTenantId, ...list];

    return [
      ...tenants.map((tenantId) => ({
        id: tenantId,
        label: tenantId === this.homeTenantId ? this.homeLabel : billingTenantDisplayName(tenantId),
        description: tenantId === this.homeTenantId ? this.homeNote : undefined,
      })),
      { id: COST_CENTERS_ALL_TENANTS, label: this.allLabel, icon: 'buildings', description: this.allNote },
    ];
  });
  readonly activeId = computed(() => this.viewTenantId() ?? this.homeTenantId);

  select(tenantId: string): void {
    if (!tenantId || tenantId === this.activeId()) return;

    this.facade.setViewTenant(tenantId === this.homeTenantId ? null : tenantId);
  }
}
