import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import type { Observable } from 'rxjs';

import {
  type VehicleMutation,
  type VehicleRequest,
  type VehicleResourceKey,
  type VehicleResourceMap,
  clearVehicleMutation,
  clearVehicleResource,
  loadVehicleResource,
  runVehicleMutation,
  setVehicleViewTenant,
} from './vehicles.actions';
import type { VehicleResource } from './vehicles.reducer';
import {
  selectVehicleLastMutation,
  selectVehicleMutating,
  selectVehicleMutationError,
  selectVehicleMutationKind,
  selectVehicleResource,
  selectVehicleViewTenantId,
} from './vehicles.selectors';

/**
 * Fleet state: one resource slice per read request kind (`load({ key, ... })` → `resource$(key)`), one mutation
 * pipeline (`mutate({ kind, ... })`, then the affected loaded resources reload) and the viewed tenant.
 */
@Injectable()
export class VehiclesFacade {
  private readonly store = inject(Store);

  readonly viewTenantId$ = this.store.select(selectVehicleViewTenantId);
  readonly mutating$ = this.store.select(selectVehicleMutating);
  readonly mutationKind$ = this.store.select(selectVehicleMutationKind);
  readonly mutationError$ = this.store.select(selectVehicleMutationError);
  readonly lastMutation$ = this.store.select(selectVehicleLastMutation);

  readonly list$ = this.resource$('list');
  readonly summary$ = this.resource$('summary');
  readonly statistics$ = this.resource$('statistics');
  readonly detail$ = this.resource$('detail');
  readonly trips$ = this.resource$('trips');
  readonly recentTrips$ = this.resource$('recentTrips');
  readonly trip$ = this.resource$('trip');
  readonly tripRevisions$ = this.resource$('tripRevisions');
  readonly tripTrack$ = this.resource$('tripTrack');
  readonly fuel$ = this.resource$('fuel');
  readonly maintenanceItems$ = this.resource$('maintenanceItems');
  readonly maintenanceRecords$ = this.resource$('maintenanceRecords');
  readonly drivers$ = this.resource$('drivers');
  readonly licenceChecks$ = this.resource$('licenceChecks');
  readonly accidents$ = this.resource$('accidents');
  readonly accident$ = this.resource$('accident');
  readonly attachments$ = this.resource$('attachments');

  resource$<K extends VehicleResourceKey>(key: K): Observable<VehicleResource<VehicleResourceMap[K]>> {
    return this.store.select(selectVehicleResource(key));
  }

  load(request: VehicleRequest): void {
    this.store.dispatch(loadVehicleResource({ request }));
  }

  clear(key: VehicleResourceKey): void {
    this.store.dispatch(clearVehicleResource({ key }));
  }

  mutate(mutation: VehicleMutation): void {
    this.store.dispatch(runVehicleMutation({ mutation }));
  }

  clearMutation(): void {
    this.store.dispatch(clearVehicleMutation());
  }

  /** `null` = own tenant; another tenant id or `all` (global views only). Reloads every loaded resource. */
  setViewTenant(viewTenantId: string | null): void {
    this.store.dispatch(setVehicleViewTenant({ viewTenantId }));
  }
}
