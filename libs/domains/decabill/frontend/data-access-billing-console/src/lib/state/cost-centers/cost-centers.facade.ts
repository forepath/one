import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import type { Observable } from 'rxjs';

import {
  type CostCenterMutation,
  type CostCenterRequest,
  type CostCenterResourceKey,
  type CostCenterResourceMap,
  clearCostCenterMutation,
  clearCostCenterResource,
  loadCostCenterResource,
  runCostCenterMutation,
  setCostCenterViewTenant,
} from './cost-centers.actions';
import type { CostCenterResource } from './cost-centers.reducer';
import {
  selectCostCenterLastMutation,
  selectCostCenterMutating,
  selectCostCenterMutationError,
  selectCostCenterMutationKind,
  selectCostCenterResource,
  selectCostCenterViewTenantId,
} from './cost-centers.selectors';

/**
 * Cost accounting state: one resource slice per read request kind (`load({ key, ... })` → `resource$(key)`), one
 * mutation pipeline (`mutate({ kind, ... })`, then the affected loaded resources reload) and the viewed tenant.
 */
@Injectable()
export class CostCentersFacade {
  private readonly store = inject(Store);

  readonly viewTenantId$ = this.store.select(selectCostCenterViewTenantId);
  readonly mutating$ = this.store.select(selectCostCenterMutating);
  readonly mutationKind$ = this.store.select(selectCostCenterMutationKind);
  readonly mutationError$ = this.store.select(selectCostCenterMutationError);
  readonly lastMutation$ = this.store.select(selectCostCenterLastMutation);

  readonly list$ = this.resource$('list');
  readonly options$ = this.resource$('options');
  readonly summary$ = this.resource$('summary');
  readonly statistics$ = this.resource$('statistics');
  readonly detail$ = this.resource$('detail');
  readonly bookings$ = this.resource$('bookings');
  readonly assignmentTargets$ = this.resource$('assignmentTargets');
  readonly assignmentCoverage$ = this.resource$('assignmentCoverage');
  readonly allocationKeys$ = this.resource$('allocationKeys');
  readonly allocationRuns$ = this.resource$('allocationRuns');
  readonly allocationPreview$ = this.resource$('allocationPreview');

  resource$<K extends CostCenterResourceKey>(key: K): Observable<CostCenterResource<CostCenterResourceMap[K]>> {
    return this.store.select(selectCostCenterResource(key));
  }

  load(request: CostCenterRequest): void {
    this.store.dispatch(loadCostCenterResource({ request }));
  }

  clear(key: CostCenterResourceKey): void {
    this.store.dispatch(clearCostCenterResource({ key }));
  }

  mutate(mutation: CostCenterMutation): void {
    this.store.dispatch(runCostCenterMutation({ mutation }));
  }

  clearMutation(): void {
    this.store.dispatch(clearCostCenterMutation());
  }

  /** `null` = own tenant; another tenant id or `all` (global views only). Reloads every loaded resource. */
  setViewTenant(viewTenantId: string | null): void {
    this.store.dispatch(setCostCenterViewTenant({ viewTenantId }));
  }
}
