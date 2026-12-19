import { createAction, props } from '@ngrx/store';

import type {
  CreateWebhookEndpointDto,
  RotateWebhookSigningSecretDto,
  UpdateWebhookEndpointDto,
  WebhookDeliveryResponseDto,
  WebhookEndpointResponseDto,
  WebhookEventTypeResponseDto,
} from '../../types/webhook-endpoint.types';

export const loadAdminWebhookEventTypes = createAction('[Admin Webhooks] Load Event Types');

export const loadAdminWebhookEventTypesSuccess = createAction(
  '[Admin Webhooks] Load Event Types Success',
  props<{ eventTypes: WebhookEventTypeResponseDto[] }>(),
);

export const loadAdminWebhookEventTypesFailure = createAction(
  '[Admin Webhooks] Load Event Types Failure',
  props<{ error: string }>(),
);

export const createAdminWebhook = createAction('[Admin Webhooks] Create', props<{ dto: CreateWebhookEndpointDto }>());

export const createAdminWebhookSuccess = createAction(
  '[Admin Webhooks] Create Success',
  props<{ endpoint: WebhookEndpointResponseDto }>(),
);

export const createAdminWebhookFailure = createAction('[Admin Webhooks] Create Failure', props<{ error: string }>());

export const updateAdminWebhook = createAction(
  '[Admin Webhooks] Update',
  props<{ id: string; dto: UpdateWebhookEndpointDto }>(),
);

export const updateAdminWebhookSuccess = createAction(
  '[Admin Webhooks] Update Success',
  props<{ endpoint: WebhookEndpointResponseDto }>(),
);

export const updateAdminWebhookFailure = createAction('[Admin Webhooks] Update Failure', props<{ error: string }>());

export const deleteAdminWebhook = createAction('[Admin Webhooks] Delete', props<{ id: string }>());

export const deleteAdminWebhookSuccess = createAction('[Admin Webhooks] Delete Success', props<{ id: string }>());

export const deleteAdminWebhookFailure = createAction('[Admin Webhooks] Delete Failure', props<{ error: string }>());

export const testAdminWebhook = createAction('[Admin Webhooks] Test', props<{ id: string }>());

export const testAdminWebhookSuccess = createAction(
  '[Admin Webhooks] Test Success',
  props<{ delivery: WebhookDeliveryResponseDto }>(),
);

export const testAdminWebhookFailure = createAction('[Admin Webhooks] Test Failure', props<{ error: string }>());

export const clearAdminWebhookTestResult = createAction('[Admin Webhooks] Clear Test Result');

export const rotateAdminWebhookSigningSecret = createAction(
  '[Admin Webhooks] Rotate Signing Secret',
  props<{ id: string; dto: RotateWebhookSigningSecretDto }>(),
);

export const rotateAdminWebhookSigningSecretSuccess = createAction(
  '[Admin Webhooks] Rotate Signing Secret Success',
  props<{ endpoint: WebhookEndpointResponseDto }>(),
);

export const rotateAdminWebhookSigningSecretFailure = createAction(
  '[Admin Webhooks] Rotate Signing Secret Failure',
  props<{ error: string }>(),
);

export const clearAdminWebhookRotatedSigningSecret = createAction('[Admin Webhooks] Clear Rotated Signing Secret');

export const clearAdminWebhookCreatedSigningSecret = createAction('[Admin Webhooks] Clear Created Signing Secret');

export const clearAdminWebhooksError = createAction('[Admin Webhooks] Clear Error');
