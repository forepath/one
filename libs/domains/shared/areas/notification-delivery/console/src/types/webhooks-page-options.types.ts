import type { WebhookEventTexts } from '@forepath/notification-delivery-api';
import type { Observable } from 'rxjs';

export interface WebhooksEnvironment {
  /** Base REST API URL (no trailing slash). */
  apiUrl: string;
  /** Path of the routes below it, such as `admin/webhooks`. */
  basePath: string;
}

export interface WebhookWorkspace {
  id: string;
  label: string;
}

/** What the application knows. The functions run where `inject` works. */
export interface WebhooksPageOptions {
  environment: () => WebhooksEnvironment;
  /** Names of the events of the application. */
  eventTexts: readonly (() => WebhookEventTexts)[];
  /** Only if webhooks can be limited to one workspace. */
  workspaces?: () => Observable<readonly WebhookWorkspace[]>;
}
