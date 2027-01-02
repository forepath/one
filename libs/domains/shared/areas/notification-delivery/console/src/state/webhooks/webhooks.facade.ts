import { inject, Injectable } from '@angular/core';
import type { Webhook, WebhookInput } from '@forepath/notification-delivery-api';
import { Store } from '@ngrx/store';

import type { WebhookBulkKind, WebhookQuery } from '../../types/webhooks.types';

import { WebhooksActions } from './webhooks.actions';
import { selectWebhooksState } from './webhooks.selectors';

@Injectable()
export class WebhooksFacade {
  private readonly store = inject(Store);

  readonly state = this.store.selectSignal(selectWebhooksState);

  enter(): void {
    this.store.dispatch(WebhooksActions.enter());
  }

  load(change: Partial<WebhookQuery> = {}): void {
    this.store.dispatch(WebhooksActions.load({ query: { ...this.state().query, ...change } }));
  }

  reload(): void {
    this.store.dispatch(WebhooksActions.reload());
  }

  /** Forgets the error and the secret of the last form. */
  openForm(): void {
    this.store.dispatch(WebhooksActions.openForm());
  }

  create(webhook: WebhookInput): void {
    this.store.dispatch(WebhooksActions.create({ webhook }));
  }

  update({ id, version }: Webhook, changes: Partial<WebhookInput>): void {
    this.store.dispatch(WebhooksActions.update({ id, changes, version }));
  }

  dismissConflict(): void {
    this.store.dispatch(WebhooksActions.dismissConflict());
  }

  remove(id: string): void {
    this.store.dispatch(WebhooksActions.remove({ id }));
  }

  test(id: string): void {
    this.store.dispatch(WebhooksActions.test({ id }));
  }

  runBulk(kind: WebhookBulkKind, webhooks: readonly Webhook[]): void {
    if (webhooks.length > 0) this.store.dispatch(WebhooksActions.runBulk({ kind, webhooks }));
  }

  rotateSecret(id: string, overlapHours: number): void {
    this.store.dispatch(WebhooksActions.rotateSecret({ id, overlapHours }));
  }

  forgetSecret(): void {
    this.store.dispatch(WebhooksActions.forgetSecret());
  }

  loadDeliveries(id: string, page: number, pageSize: number): void {
    this.store.dispatch(WebhooksActions.loadDeliveries({ id, page, pageSize }));
  }

  closeDeliveries(): void {
    this.store.dispatch(WebhooksActions.closeDeliveries());
  }
}
