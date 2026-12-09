import { Injectable, inject } from '@angular/core';
import { Actions, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { map, type Observable } from 'rxjs';

import type { ShippingZoneInput } from '../../types/shipping.types';

import {
  createAdminShippingZone,
  createAdminShippingZoneFailure,
  createAdminShippingZoneSuccess,
  deleteAdminShippingZone,
  deleteAdminShippingZoneFailure,
  deleteAdminShippingZoneSuccess,
  loadAdminShippingZones,
  updateAdminShippingZone,
  updateAdminShippingZoneFailure,
  updateAdminShippingZoneSuccess,
} from './admin-shipping-zones.actions';
import {
  selectAdminShippingZones,
  selectAdminShippingZonesError,
  selectAdminShippingZonesLoaded,
  selectAdminShippingZonesLoading,
  selectAdminShippingZonesSaveError,
  selectAdminShippingZonesSaving,
} from './admin-shipping-zones.selectors';

/** Outcome of a create / update / delete (modals close on `ok`, show `error` otherwise). */
export interface AdminShippingZoneMutationResult {
  kind: 'create' | 'update' | 'delete';
  ok: boolean;
  error?: string;
}

@Injectable()
export class AdminShippingZonesFacade {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);

  readonly zones$ = this.store.select(selectAdminShippingZones);
  readonly loaded$ = this.store.select(selectAdminShippingZonesLoaded);
  readonly loading$ = this.store.select(selectAdminShippingZonesLoading);
  readonly saving$ = this.store.select(selectAdminShippingZonesSaving);
  readonly error$ = this.store.select(selectAdminShippingZonesError);
  readonly saveError$ = this.store.select(selectAdminShippingZonesSaveError);

  /** Emits after every create / update / delete. */
  readonly mutated$: Observable<AdminShippingZoneMutationResult> = this.actions$.pipe(
    ofType(
      createAdminShippingZoneSuccess,
      createAdminShippingZoneFailure,
      updateAdminShippingZoneSuccess,
      updateAdminShippingZoneFailure,
      deleteAdminShippingZoneSuccess,
      deleteAdminShippingZoneFailure,
    ),
    map((action): AdminShippingZoneMutationResult => {
      const kind = action.type.includes('Create') ? 'create' : action.type.includes('Update') ? 'update' : 'delete';

      return 'error' in action ? { kind, ok: false, error: action.error } : { kind, ok: true };
    }),
  );

  load(): void {
    this.store.dispatch(loadAdminShippingZones());
  }

  create(dto: ShippingZoneInput): void {
    this.store.dispatch(createAdminShippingZone({ dto }));
  }

  update(id: string, dto: ShippingZoneInput): void {
    this.store.dispatch(updateAdminShippingZone({ id, dto }));
  }

  delete(id: string): void {
    this.store.dispatch(deleteAdminShippingZone({ id }));
  }
}
