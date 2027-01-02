import type { CustomerProfileResponse } from '@decabill/profiles-api';
import { createAction, props } from '@ngrx/store';

import type { CustomerProfileDto } from '../../types/profile-requests.types';

// Load Customer Profile Actions
export const loadCustomerProfile = createAction('[Customer Profile] Load Customer Profile');

/** After a live notice, without a sign of loading. */
export const refreshCustomerProfile = createAction('[Customer Profile] Refresh Customer Profile');

export const loadCustomerProfileSuccess = createAction(
  '[Customer Profile] Load Customer Profile Success',
  props<{ profile: CustomerProfileResponse }>(),
);

export const loadCustomerProfileFailure = createAction(
  '[Customer Profile] Load Customer Profile Failure',
  props<{ error: string }>(),
);

// Update Customer Profile Actions
export const updateCustomerProfile = createAction(
  '[Customer Profile] Update Customer Profile',
  /** `currency`: new billing currency (`null` = tenant default), changed after the profile; omit to keep it. */
  props<{ profile: CustomerProfileDto; version?: string; currency?: string | null }>(),
);

export const updateCustomerProfileSuccess = createAction(
  '[Customer Profile] Update Customer Profile Success',
  props<{ profile: CustomerProfileResponse }>(),
);

export const updateCustomerProfileFailure = createAction(
  '[Customer Profile] Update Customer Profile Failure',
  /** `savedVersion`: the profile itself was saved, only its currency was not. */
  props<{ error: string; savedVersion?: string }>(),
);

/** Somebody else has changed the profile in the meantime. Nothing was saved. */
export const customerProfileConflict = createAction(
  '[Customer Profile] Conflict',
  props<{ current: CustomerProfileResponse }>(),
);

/** A dialog opens fresh, or the person goes back to the form. */
export const clearCustomerProfileRefusal = createAction('[Customer Profile] Clear Refusal');

export const setupAutoBilling = createAction('[Customer Profile] Setup Auto Billing');

export const setupAutoBillingSuccess = createAction(
  '[Customer Profile] Setup Auto Billing Success',
  props<{ setupUrl: string }>(),
);

export const setupAutoBillingFailure = createAction(
  '[Customer Profile] Setup Auto Billing Failure',
  props<{ error: string }>(),
);

export const enableAutoBilling = createAction('[Customer Profile] Enable Auto Billing');

export const enableAutoBillingSuccess = createAction(
  '[Customer Profile] Enable Auto Billing Success',
  props<{ profile: CustomerProfileResponse }>(),
);

export const enableAutoBillingFailure = createAction(
  '[Customer Profile] Enable Auto Billing Failure',
  props<{ error: string }>(),
);

export const disableAutoBilling = createAction('[Customer Profile] Disable Auto Billing');

export const disableAutoBillingSuccess = createAction(
  '[Customer Profile] Disable Auto Billing Success',
  props<{ profile: CustomerProfileResponse }>(),
);

export const disableAutoBillingFailure = createAction(
  '[Customer Profile] Disable Auto Billing Failure',
  props<{ error: string }>(),
);

// Clear Customer Profile Actions
export const clearCustomerProfile = createAction('[Customer Profile] Clear Customer Profile');
