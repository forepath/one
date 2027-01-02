import { ChangeDetectionStrategy, Component, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { NOTIFICATION_DELIVERY_AREA, type Webhook } from '@forepath/notification-delivery-api';
import {
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcPageHeaderComponent,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { debounceTime, filter, map } from 'rxjs';

import { WebhookCreateModalComponent } from '../../components/webhook-create-modal/webhook-create-modal.component';
import { WebhookDeliveriesModalComponent } from '../../components/webhook-deliveries-modal/webhook-deliveries-modal.component';
import { WebhookEditModalComponent } from '../../components/webhook-edit-modal/webhook-edit-modal.component';
import { WebhookListComponent } from '../../components/webhook-list/webhook-list.component';
import { WebhookRotateSecretModalComponent } from '../../components/webhook-rotate-secret-modal/webhook-rotate-secret-modal.component';
import { WebhooksFacade } from '../../state/webhooks/webhooks.facade';
import type { WebhookAction, WebhookBulkKind } from '../../types/webhooks.types';

type DialogKind = 'create' | 'edit' | 'delete' | 'bulk-delete' | 'deliveries' | 'rotate-secret';

const SEARCH_DEBOUNCE_MS = 300;

@Component({
  selector: 'shared-webhooks-page',
  imports: [
    FpcConfirmDialogComponent,
    FpcPageHeaderComponent,
    WebhookCreateModalComponent,
    WebhookDeliveriesModalComponent,
    WebhookEditModalComponent,
    WebhookListComponent,
    WebhookRotateSecretModalComponent,
  ],
  templateUrl: './webhooks-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0 w-100 overflow-hidden border-top' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebhooksPageComponent {
  protected readonly facade = inject(WebhooksFacade);

  protected readonly state = this.facade.state;
  protected readonly title = $localize`:@@featureNotifications-title:Webhooks`;
  protected readonly deleteLabel = $localize`:@@sharedDataList-delete:Delete`;
  protected readonly search = signal('');
  /** After a bulk action only those stay selected with which it did not work. */
  protected readonly selected = linkedSignal(() => this.state().selectedIds);
  protected readonly dialog = signal<{ kind: DialogKind; webhook?: Webhook } | null>(null);

  constructor() {
    this.facade.enter();
    liveReload(NOTIFICATION_DELIVERY_AREA, () => this.facade.reload());
    toObservable(this.search)
      .pipe(
        map((text) => text.trim()),
        debounceTime(SEARCH_DEBOUNCE_MS),
        filter((text) => text !== this.state().query.search),
        takeUntilDestroyed(),
      )
      .subscribe((search) => this.facade.load({ search, page: 1 }));
    effect(() => {
      if (this.state().savedCount > 0) untracked(() => this.dialog.set(null));
    });
  }

  protected open(kind: DialogKind, webhook?: Webhook): void {
    this.facade.openForm();
    this.dialog.set({ kind, webhook });
  }

  protected close(): void {
    this.dialog.set(null);
    this.facade.forgetSecret();
  }

  protected closeDeliveries(): void {
    this.close();
    this.facade.closeDeliveries();
  }

  protected confirmDelete(id: string): void {
    this.close();
    this.facade.remove(id);
  }

  protected confirmBulkDelete(): void {
    this.close();
    this.facade.runBulk('delete', this.chosen());
  }

  protected runBulk(kind: WebhookBulkKind): void {
    if (kind === 'delete') {
      this.open('bulk-delete');

      return;
    }

    this.facade.runBulk(
      kind,
      this.chosen().filter(({ enabled }) => (kind === 'enable' ? !enabled : enabled)),
    );
  }

  protected runAction(webhook: Webhook, action: WebhookAction): void {
    switch (action) {
      case 'test':
        this.facade.test(webhook.id);
        break;
      case 'enable':
      case 'disable':
        this.facade.runBulk(action, [webhook]);
        break;
      case 'copy-id':
        fpcCopyText(webhook.id);
        break;
      default:
        this.open(action, webhook);
    }
  }

  private chosen(): Webhook[] {
    return this.state().webhooks.filter(({ id }) => this.selected().includes(id));
  }
}
