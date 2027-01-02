import { type Provider, signal, type WritableSignal } from '@angular/core';
import {
  type Webhook,
  WebhookAuthType,
  type WebhookDelivery,
  type WebhookEventTexts,
  WebhookHttpMethod,
} from '@forepath/notification-delivery-api';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { NEVER, of } from 'rxjs';

import { WEBHOOK_EVENT_TEXTS, WEBHOOK_WORKSPACES, WEBHOOKS_ENVIRONMENT } from '../constants/webhooks.tokens';
import { WebhooksFacade } from '../state/webhooks/webhooks.facade';
import { initialWebhooksState, type WebhooksState } from '../state/webhooks/webhooks.reducer';

export function createTestWebhook(change: Partial<Webhook> = {}): Webhook {
  return {
    id: 'w1',
    version: 'v1',
    clientId: null,
    name: 'Shop',
    url: 'https://example.com/hook',
    httpMethod: WebhookHttpMethod.POST,
    subscribedEvents: ['order.placed'],
    enabled: true,
    authType: WebhookAuthType.NONE,
    authHeaderName: null,
    hasAuthValue: false,
    consecutiveFailures: 0,
    disabledReason: null,
    createdAt: '2027-01-01T10:00:00Z',
    updatedAt: '2027-01-01T11:00:00Z',
    ...change,
  };
}

export function createTestDelivery(change: Partial<WebhookDelivery> = {}): WebhookDelivery {
  return {
    id: 'd1',
    endpointId: 'w1',
    eventId: 'e1',
    eventType: 'order.placed',
    payload: { total: 5 },
    httpStatus: 200,
    responseBody: 'ok',
    success: true,
    attempt: 1,
    errorMessage: null,
    createdAt: '2027-01-01T10:00:00Z',
    ...change,
  };
}

const EVENT_TEXTS: WebhookEventTexts = { 'order.placed': { label: 'Order placed', description: 'A customer orders.' } };

export function provideWebhookTokens({ hasWorkspaces = false } = {}): Provider[] {
  return [
    { provide: WEBHOOKS_ENVIRONMENT, useValue: { apiUrl: '/api', basePath: 'admin/webhooks' } },
    { provide: WEBHOOK_EVENT_TEXTS, useValue: [() => EVENT_TEXTS] },
    { provide: WEBHOOK_WORKSPACES, useValue: hasWorkspaces ? of([{ id: 'c1', label: 'Alpha' }]) : null },
  ];
}

/** The facade without a store. Change `state` to move on. */
export function createFacadeDouble(
  change: Partial<WebhooksState> = {},
): { state: WritableSignal<WebhooksState> } & Record<Exclude<keyof WebhooksFacade, 'state'>, jest.Mock> {
  return {
    state: signal<WebhooksState>({ ...initialWebhooksState, ...change }),
    enter: jest.fn(),
    load: jest.fn(),
    reload: jest.fn(),
    openForm: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    dismissConflict: jest.fn(),
    remove: jest.fn(),
    test: jest.fn(),
    runBulk: jest.fn(),
    rotateSecret: jest.fn(),
    forgetSecret: jest.fn(),
    loadDeliveries: jest.fn(),
    closeDeliveries: jest.fn(),
  };
}

export const provideFacadeDouble = (facade: ReturnType<typeof createFacadeDouble>): Provider[] => [
  { provide: WebhooksFacade, useValue: facade },
  { provide: LiveConnection, useValue: { watch: jest.fn(() => NEVER) } },
];

/** The table asks for the width of the window, which the test environment does not know. */
export function provideMatchMedia(): void {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }) as never;
}
