import type { Webhook, WebhookDelivery } from '@forepath/notification-delivery-api';
import { FPC_DEFAULT_PAGE_SIZE } from '@forepath/shared/frontend/ui-components';
import { createReducer, on } from '@ngrx/store';

import type { RevealedSecret, WebhookQuery } from '../../types/webhooks.types';

import { WebhooksActions } from './webhooks.actions';

export const WEBHOOKS_STATE = 'webhooks';

export interface WebhooksState {
  query: WebhookQuery;
  webhooks: Webhook[];
  hasNext: boolean;
  loading: boolean;
  loadError: string | null;
  eventTypes: string[];
  eventTypesLoading: boolean;
  /** Creating, changing or deleting a webhook. */
  saving: boolean;
  /** Counts what was saved, so that forms know when to close. */
  savedCount: number;
  saveError: string | null;
  conflict: Webhook | null;
  bulkBusy: boolean;
  /** What is left of the selection after a bulk action. */
  selectedIds: readonly string[];
  rotating: boolean;
  rotateError: string | null;
  revealedSecret: RevealedSecret | null;
  deliveries: WebhookDelivery[];
  deliveriesTotal: number;
  deliveriesLoading: boolean;
  deliveriesError: string | null;
}

export const initialWebhooksState: WebhooksState = {
  query: { search: '', page: 1, pageSize: FPC_DEFAULT_PAGE_SIZE },
  webhooks: [],
  hasNext: false,
  loading: false,
  loadError: null,
  eventTypes: [],
  eventTypesLoading: false,
  saving: false,
  savedCount: 0,
  saveError: null,
  conflict: null,
  bulkBusy: false,
  selectedIds: [],
  rotating: false,
  rotateError: null,
  revealedSecret: null,
  deliveries: [],
  deliveriesTotal: 0,
  deliveriesLoading: false,
  deliveriesError: null,
};

const toRevealedSecret = ({
  id,
  signingSecret,
  previousSigningSecretExpiresAt,
}: Webhook): WebhooksState['revealedSecret'] =>
  signingSecret ? { webhookId: id, signingSecret, previousExpiresAt: previousSigningSecretExpiresAt ?? null } : null;

export const webhooksReducer = createReducer<WebhooksState>(
  initialWebhooksState,
  on(WebhooksActions.enter, ({ eventTypes, query: { pageSize } }) => ({
    ...initialWebhooksState,
    query: { search: '', page: 1, pageSize },
    eventTypes,
    loading: true,
    eventTypesLoading: true,
  })),
  on(WebhooksActions.load, (state, { query }) => ({ ...state, query, loading: true, loadError: null })),
  on(WebhooksActions.loadSuccess, (state, { webhooks, hasNext }) => ({
    ...state,
    webhooks,
    hasNext,
    loading: false,
    loadError: null,
  })),
  on(WebhooksActions.loadFailure, (state, { error }) => ({ ...state, loading: false, loadError: error })),
  on(WebhooksActions.loadEventTypesSuccess, (state, { eventTypes }) => ({
    ...state,
    eventTypes,
    eventTypesLoading: false,
  })),
  on(WebhooksActions.loadEventTypesFailure, (state) => ({ ...state, eventTypesLoading: false })),
  on(WebhooksActions.openForm, (state) => ({ ...state, saveError: null, conflict: null, revealedSecret: null })),
  on(WebhooksActions.create, WebhooksActions.update, WebhooksActions.remove, (state) => ({
    ...state,
    saving: true,
    saveError: null,
    conflict: null,
  })),
  on(WebhooksActions.createSuccess, (state, { webhook }) => ({
    ...state,
    saving: false,
    revealedSecret: toRevealedSecret(webhook),
  })),
  on(WebhooksActions.updateSuccess, (state) => ({ ...state, saving: false, savedCount: state.savedCount + 1 })),
  on(WebhooksActions.removeSuccess, WebhooksActions.actionFailure, (state) => ({ ...state, saving: false })),
  on(WebhooksActions.saveFailure, (state, { error, conflict }) => ({
    ...state,
    saving: false,
    saveError: conflict ? null : error,
    conflict,
  })),
  on(WebhooksActions.dismissConflict, (state) => ({ ...state, conflict: null })),
  on(WebhooksActions.runBulk, (state) => ({ ...state, bulkBusy: true })),
  on(WebhooksActions.runBulkSuccess, (state, { openIds }) => ({ ...state, bulkBusy: false, selectedIds: openIds })),
  on(WebhooksActions.rotateSecret, (state) => ({
    ...state,
    rotating: true,
    rotateError: null,
    revealedSecret: null,
  })),
  on(WebhooksActions.rotateSecretSuccess, (state, { webhook }) => ({
    ...state,
    rotating: false,
    revealedSecret: toRevealedSecret(webhook),
  })),
  on(WebhooksActions.rotateSecretFailure, (state, { error }) => ({ ...state, rotating: false, rotateError: error })),
  on(WebhooksActions.forgetSecret, (state) => ({ ...state, rotateError: null, revealedSecret: null })),
  on(WebhooksActions.loadDeliveries, (state) => ({ ...state, deliveriesLoading: true, deliveriesError: null })),
  on(WebhooksActions.loadDeliveriesSuccess, (state, { deliveries: { items, total } }) => ({
    ...state,
    deliveries: items,
    deliveriesTotal: total,
    deliveriesLoading: false,
  })),
  on(WebhooksActions.loadDeliveriesFailure, (state, { error }) => ({
    ...state,
    deliveriesLoading: false,
    deliveriesError: error,
  })),
  on(WebhooksActions.closeDeliveries, (state) => ({
    ...state,
    deliveries: [],
    deliveriesTotal: 0,
    deliveriesLoading: false,
    deliveriesError: null,
  })),
);
