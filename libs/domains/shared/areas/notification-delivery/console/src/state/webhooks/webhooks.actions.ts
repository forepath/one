import type { Webhook, WebhookDeliveries, WebhookDelivery, WebhookInput } from '@forepath/notification-delivery-api';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { WebhookBulkKind, WebhookQuery, WebhookSaveFailure } from '../../types/webhooks.types';

export const WebhooksActions = createActionGroup({
  source: 'Webhooks',
  events: {
    /** The page was opened. It starts without a search and without what was chosen before. */
    enter: emptyProps(),
    load: props<{ query: WebhookQuery }>(),
    /** Loads the shown page again, without a loading indicator. */
    reload: emptyProps(),
    loadSuccess: props<{ webhooks: Webhook[]; hasNext: boolean }>(),
    loadFailure: props<{ error: string }>(),
    loadEventTypesSuccess: props<{ eventTypes: string[] }>(),
    loadEventTypesFailure: emptyProps(),
    openForm: emptyProps(),
    create: props<{ webhook: WebhookInput }>(),
    createSuccess: props<{ webhook: Webhook }>(),
    update: props<{ id: string; changes: Partial<WebhookInput>; version: string }>(),
    updateSuccess: props<{ webhook: Webhook }>(),
    saveFailure: props<WebhookSaveFailure>(),
    dismissConflict: emptyProps(),
    remove: props<{ id: string }>(),
    removeSuccess: emptyProps(),
    test: props<{ id: string }>(),
    testSuccess: props<{ delivery: WebhookDelivery }>(),
    actionFailure: props<{ error: string }>(),
    runBulk: props<{ kind: WebhookBulkKind; webhooks: readonly Webhook[] }>(),
    runBulkSuccess: props<{ openIds: string[] }>(),
    rotateSecret: props<{ id: string; overlapHours: number }>(),
    rotateSecretSuccess: props<{ webhook: Webhook }>(),
    rotateSecretFailure: props<{ error: string }>(),
    forgetSecret: emptyProps(),
    loadDeliveries: props<{ id: string; page: number; pageSize: number }>(),
    loadDeliveriesSuccess: props<{ deliveries: WebhookDeliveries }>(),
    loadDeliveriesFailure: props<{ error: string }>(),
    closeDeliveries: emptyProps(),
  },
});
