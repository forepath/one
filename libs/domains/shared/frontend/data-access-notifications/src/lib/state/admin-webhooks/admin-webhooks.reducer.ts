import { createReducer, on } from '@ngrx/store';

import type {
  RevealedWebhookSigningSecret,
  WebhookDeliveryResponseDto,
  WebhookEventTypeResponseDto,
} from '../../types/webhook-endpoint.types';

import {
  clearAdminWebhookCreatedSigningSecret,
  clearAdminWebhookRotatedSigningSecret,
  clearAdminWebhookTestResult,
  clearAdminWebhooksError,
  createAdminWebhook,
  createAdminWebhookFailure,
  createAdminWebhookSuccess,
  deleteAdminWebhook,
  deleteAdminWebhookFailure,
  deleteAdminWebhookSuccess,
  loadAdminWebhookEventTypes,
  loadAdminWebhookEventTypesFailure,
  loadAdminWebhookEventTypesSuccess,
  rotateAdminWebhookSigningSecret,
  rotateAdminWebhookSigningSecretFailure,
  rotateAdminWebhookSigningSecretSuccess,
  testAdminWebhook,
  testAdminWebhookFailure,
  testAdminWebhookSuccess,
  updateAdminWebhook,
  updateAdminWebhookFailure,
  updateAdminWebhookSuccess,
} from './admin-webhooks.actions';

export interface AdminWebhooksState {
  saving: boolean;
  deleting: boolean;
  testing: boolean;
  error: string | null;
  eventTypes: WebhookEventTypeResponseDto[];
  eventTypesLoading: boolean;
  eventTypesError: string | null;
  lastCreatedSigningSecret: string | null;
  lastTestDelivery: WebhookDeliveryResponseDto | null;
  rotating: boolean;
  rotateError: string | null;
  /** New signing secret of the last rotation (shown once, cleared when the dialog closes). */
  lastRotatedSigningSecret: RevealedWebhookSigningSecret | null;
}

export const initialAdminWebhooksState: AdminWebhooksState = {
  saving: false,
  deleting: false,
  testing: false,
  error: null,
  eventTypes: [],
  eventTypesLoading: false,
  eventTypesError: null,
  lastCreatedSigningSecret: null,
  lastTestDelivery: null,
  rotating: false,
  rotateError: null,
  lastRotatedSigningSecret: null,
};

export const adminWebhooksReducer = createReducer(
  initialAdminWebhooksState,
  on(loadAdminWebhookEventTypes, (state) => ({
    ...state,
    eventTypesLoading: true,
    eventTypesError: null,
  })),
  on(loadAdminWebhookEventTypesSuccess, (state, { eventTypes }) => ({
    ...state,
    eventTypesLoading: false,
    eventTypes,
    eventTypesError: null,
  })),
  on(loadAdminWebhookEventTypesFailure, (state, { error }) => ({
    ...state,
    eventTypesLoading: false,
    eventTypesError: error,
  })),
  on(createAdminWebhook, (state) => ({ ...state, saving: true, error: null })),
  on(createAdminWebhookSuccess, (state, { endpoint }) => ({
    ...state,
    saving: false,
    lastCreatedSigningSecret: endpoint.signingSecret ?? null,
    error: null,
  })),
  on(createAdminWebhookFailure, (state, { error }) => ({ ...state, saving: false, error })),
  on(updateAdminWebhook, (state) => ({ ...state, saving: true, error: null })),
  on(updateAdminWebhookSuccess, (state) => ({ ...state, saving: false, error: null })),
  on(updateAdminWebhookFailure, (state, { error }) => ({ ...state, saving: false, error })),
  on(deleteAdminWebhook, (state) => ({ ...state, deleting: true, error: null })),
  on(deleteAdminWebhookSuccess, (state) => ({ ...state, deleting: false, error: null })),
  on(deleteAdminWebhookFailure, (state, { error }) => ({ ...state, deleting: false, error })),
  on(testAdminWebhook, (state) => ({ ...state, testing: true, error: null, lastTestDelivery: null })),
  on(testAdminWebhookSuccess, (state, { delivery }) => ({
    ...state,
    testing: false,
    lastTestDelivery: delivery,
    error: null,
  })),
  on(testAdminWebhookFailure, (state, { error }) => ({ ...state, testing: false, error })),
  on(rotateAdminWebhookSigningSecret, (state) => ({
    ...state,
    rotating: true,
    rotateError: null,
    lastRotatedSigningSecret: null,
  })),
  on(rotateAdminWebhookSigningSecretSuccess, (state, { endpoint }) => {
    const { signingSecret } = endpoint;

    return {
      ...state,
      rotating: false,
      rotateError: null,
      lastRotatedSigningSecret: signingSecret
        ? {
            endpointId: endpoint.id,
            signingSecret,
            previousSigningSecretExpiresAt: endpoint.previousSigningSecretExpiresAt ?? null,
          }
        : null,
    };
  }),
  on(rotateAdminWebhookSigningSecretFailure, (state, { error }) => ({ ...state, rotating: false, rotateError: error })),
  on(clearAdminWebhookRotatedSigningSecret, (state) => ({
    ...state,
    rotateError: null,
    lastRotatedSigningSecret: null,
  })),
  on(clearAdminWebhookTestResult, (state) => ({ ...state, lastTestDelivery: null })),
  on(clearAdminWebhookCreatedSigningSecret, (state) => ({ ...state, lastCreatedSigningSecret: null })),
  on(clearAdminWebhooksError, (state) => ({ ...state, error: null })),
);
