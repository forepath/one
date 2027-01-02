import type { CanActivateFn, Route } from '@angular/router';
import { buildPageTitle } from '@forepath/shared/frontend/util-configuration';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { WEBHOOK_EVENT_TEXTS, WEBHOOK_WORKSPACES, WEBHOOKS_ENVIRONMENT } from './constants/webhooks.tokens';
import { WebhooksService } from './services/webhooks.service';
import { webhooksEffects } from './state/webhooks/webhooks.effects';
import { WebhooksFacade } from './state/webhooks/webhooks.facade';
import { WEBHOOKS_STATE, webhooksReducer } from './state/webhooks/webhooks.reducer';
import type { WebhooksPageOptions } from './types/webhooks-page-options.types';

/** The Webhooks page. The application decides who may open it. */
export function createWebhooksRoutes(canActivate: CanActivateFn[], options: WebhooksPageOptions): Route[] {
  const { environment, eventTexts, workspaces } = options;

  return [
    {
      path: 'webhooks',
      canActivate,
      title: () => buildPageTitle($localize`:@@featureNotifications-webhooksPage:Webhooks`),
      providers: [
        { provide: WEBHOOKS_ENVIRONMENT, useFactory: environment },
        { provide: WEBHOOK_EVENT_TEXTS, useValue: eventTexts },
        { provide: WEBHOOK_WORKSPACES, useFactory: workspaces ?? ((): null => null) },
        WebhooksService,
        WebhooksFacade,
        provideState(WEBHOOKS_STATE, webhooksReducer),
        provideEffects(webhooksEffects),
      ],
      loadComponent: () => import('./pages/webhooks-page/webhooks-page.component').then((m) => m.WebhooksPageComponent),
    },
  ];
}
