import { createFeatureSelector, createSelector } from '@ngrx/store';

import { WEBHOOKS_STATE, type WebhooksState } from './webhooks.reducer';

export const selectWebhooksState = createFeatureSelector<WebhooksState>(WEBHOOKS_STATE);
export const selectWebhookQuery = createSelector(selectWebhooksState, ({ query }) => query);
