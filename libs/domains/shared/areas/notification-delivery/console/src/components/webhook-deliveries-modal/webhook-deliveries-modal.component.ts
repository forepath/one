import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import type { WebhookDelivery } from '@forepath/notification-delivery-api';
import {
  FPC_DEFAULT_PAGE_SIZE,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
  FpcTableRowDetailDirective,
} from '@forepath/shared/frontend/ui-components';

import { WEBHOOK_EVENT_TEXTS } from '../../constants/webhooks.tokens';
import { deliveryStateLabel } from '../../labels/webhook-list.labels';
import { formatDeliveryBody } from '../../utils/delivery-body.utils';
import { createEventViews } from '../../utils/webhook-event-views.utils';

/** What was sent to a webhook, and what it answered. */
@Component({
  selector: 'shared-webhook-deliveries-modal',
  imports: [
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcTableCellDirective,
    FpcTableRowDetailDirective,
  ],
  templateUrl: './webhook-deliveries-modal.component.html',
  styleUrl: './webhook-deliveries-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebhookDeliveriesModalComponent {
  readonly deliveries = input.required<readonly WebhookDelivery[]>();
  readonly total = input.required<number>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);

  /** Once at the start and whenever somebody turns the page. */
  readonly pageChosen = output<{ page: number; pageSize: number }>();
  readonly closed = output<void>();

  protected readonly title = $localize`:@@featureNotifications-deliveriesTitle:Recent deliveries`;
  protected readonly eventView = createEventViews(inject(WEBHOOK_EVENT_TEXTS));
  protected readonly formatDeliveryBody = formatDeliveryBody;
  protected readonly page = signal(1);
  protected readonly pageSize = signal(FPC_DEFAULT_PAGE_SIZE);
  protected readonly expandedId = signal<string | null>(null);
  protected readonly columns: FpcTableColumn<WebhookDelivery>[] = [
    {
      id: 'state',
      label: $localize`:@@featureNotifications-deliveryStatus:Status`,
      type: 'state',
      state: deliveryStateLabel,
    },
    {
      id: 'name',
      label: $localize`:@@featureNotifications-deliveryTime:Time`,
      required: true,
      priority: 1,
    },
    {
      id: 'event',
      label: $localize`:@@featureNotifications-deliveryEvent:Event`,
      priority: 1,
    },
    {
      id: 'http',
      label: $localize`:@@featureNotifications-colHttpStatus:HTTP status`,
      value: (delivery) => delivery.httpStatus ?? null,
      align: 'end',
      priority: 2,
      sortable: false,
    },
    {
      id: 'attempt',
      label: $localize`:@@featureNotifications-deliveryAttempt:Attempt`,
      value: (delivery) => delivery.attempt,
      align: 'end',
      priority: 3,
      sortable: false,
    },
  ];

  constructor() {
    effect(() => this.pageChosen.emit({ page: this.page(), pageSize: this.pageSize() }));
  }

  protected toggle(id: string): void {
    this.expandedId.update((current) => (current === id ? null : id));
  }
}
