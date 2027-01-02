import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  BillingCapabilitiesFacade,
  billingTenantDisplayName,
  resolveBillingTenantDisplayName,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';
import { type Observable, switchMap } from 'rxjs';

import { ALL_TENANTS } from '../constants/tenant-switch.constants';
import { BillingTenantSwitchComponent, type BillingTenantSwitchOption } from '../tenant-switch/tenant-switch.component';

/** The state of an area that knows which tenant a person looks at. `null` is their own one. */
export interface TenantView {
  readonly viewTenantId$: Observable<string | null>;
  setViewTenant(tenantId: string | null): void;
}

/**
 * Tenant switch for the page header of an area: the own tenant, all others the person may see, and all together. It
 * only shows if the person may look at several tenants.
 */
@Component({
  selector: 'decabill-area-tenant-switch',
  standalone: true,
  imports: [BillingTenantSwitchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-inline-flex min-w-0 mw-100' },
  templateUrl: './area-tenant-switch.component.html',
})
export class AreaTenantSwitchComponent {
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  readonly view = input.required<TenantView>();
  /** For areas with an own right for this, such as accounting. By default the right to global views decides. */
  readonly allowed = input<boolean | null>(null);
  /** Note at "All tenants". */
  readonly allNote = input($localize`:@@featureBillingTenantSwitch-allNote:Read-only aggregation across all tenants`);

  private readonly homeTenantId = this.environment.billing?.tenantId?.trim() || 'default';
  private readonly hasGlobalViews = toSignal(this.capabilities.globalViewsAllowed$, { initialValue: false });
  private readonly viewable = toSignal(this.capabilities.viewableTenants$, { initialValue: [] as string[] });
  private readonly viewTenantId = toSignal(toObservable(this.view).pipe(switchMap((view) => view.viewTenantId$)), {
    initialValue: null,
  });

  protected readonly isVisible = computed(() => (this.allowed() ?? this.hasGlobalViews()) === true);
  protected readonly activeId = computed(() => this.viewTenantId() ?? this.homeTenantId);
  protected readonly options = computed((): BillingTenantSwitchOption[] => {
    const viewable = this.viewable() ?? [];
    const tenants = viewable.includes(this.homeTenantId) ? viewable : [this.homeTenantId, ...viewable];

    return [
      ...tenants.map((id) =>
        id === this.homeTenantId
          ? {
              id,
              label: resolveBillingTenantDisplayName(this.environment),
              description: $localize`:@@featureBillingTenantSwitch-home:Home tenant`,
            }
          : { id, label: billingTenantDisplayName(id) },
      ),
      {
        id: ALL_TENANTS,
        label: $localize`:@@featureBillingTenantSwitch-all:All tenants`,
        icon: 'buildings',
        description: this.allNote(),
      },
    ];
  });

  protected select(tenantId: string): void {
    this.view().setViewTenant(tenantId === this.homeTenantId ? null : tenantId);
  }
}
