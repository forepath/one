import { InjectionToken } from '@angular/core';
import type { WebhookEventTexts } from '@forepath/notification-delivery-api';
import type { Observable } from 'rxjs';

import type { WebhooksEnvironment, WebhookWorkspace } from '../types/webhooks-page-options.types';

export const WEBHOOKS_ENVIRONMENT = new InjectionToken<WebhooksEnvironment>('WebhooksEnvironment');
/** Functions, so that the translations are loaded first. */
export const WEBHOOK_EVENT_TEXTS = new InjectionToken<readonly (() => WebhookEventTexts)[]>('WebhookEventTexts');
export const WEBHOOK_WORKSPACES = new InjectionToken<Observable<readonly WebhookWorkspace[]> | null>(
  'WebhookWorkspaces',
);
