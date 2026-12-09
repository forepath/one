import { createAction, props } from '@ngrx/store';

import type { ShippingZone, ShippingZoneInput } from '../../types/shipping.types';

export const loadAdminShippingZones = createAction('[AdminShippingZones] Load Zones');
export const loadAdminShippingZonesSuccess = createAction(
  '[AdminShippingZones] Load Zones Success',
  props<{ zones: ShippingZone[] }>(),
);
export const loadAdminShippingZonesFailure = createAction(
  '[AdminShippingZones] Load Zones Failure',
  props<{ error: string }>(),
);

export const createAdminShippingZone = createAction(
  '[AdminShippingZones] Create Zone',
  props<{ dto: ShippingZoneInput }>(),
);
export const createAdminShippingZoneSuccess = createAction(
  '[AdminShippingZones] Create Zone Success',
  props<{ zone: ShippingZone }>(),
);
export const createAdminShippingZoneFailure = createAction(
  '[AdminShippingZones] Create Zone Failure',
  props<{ error: string }>(),
);

export const updateAdminShippingZone = createAction(
  '[AdminShippingZones] Update Zone',
  props<{ id: string; dto: ShippingZoneInput }>(),
);
export const updateAdminShippingZoneSuccess = createAction(
  '[AdminShippingZones] Update Zone Success',
  props<{ zone: ShippingZone }>(),
);
export const updateAdminShippingZoneFailure = createAction(
  '[AdminShippingZones] Update Zone Failure',
  props<{ error: string }>(),
);

export const deleteAdminShippingZone = createAction('[AdminShippingZones] Delete Zone', props<{ id: string }>());
export const deleteAdminShippingZoneSuccess = createAction(
  '[AdminShippingZones] Delete Zone Success',
  props<{ id: string }>(),
);
export const deleteAdminShippingZoneFailure = createAction(
  '[AdminShippingZones] Delete Zone Failure',
  props<{ error: string }>(),
);
