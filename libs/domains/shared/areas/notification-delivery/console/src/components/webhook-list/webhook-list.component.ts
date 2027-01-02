import { ChangeDetectionStrategy, Component, computed, inject, input, model, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { Webhook } from '@forepath/notification-delivery-api';
import {
  FpcButtonComponent,
  fpcCopyIdMenuItem,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { of } from 'rxjs';

import { WEBHOOK_EVENT_TEXTS, WEBHOOK_WORKSPACES } from '../../constants/webhooks.tokens';
import { webhookStateLabel } from '../../labels/webhook-list.labels';
import type { WebhookAction, WebhookBulkKind } from '../../types/webhooks.types';
import { createEventViews } from '../../utils/webhook-event-views.utils';

@Component({
  selector: 'shared-webhook-list',
  imports: [FpcButtonComponent, FpcDataTableComponent, FpcDatePipe, FpcEmptyStateComponent, FpcTableCellDirective],
  templateUrl: './webhook-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebhookListComponent {
  private readonly workspaces$ = inject(WEBHOOK_WORKSPACES);
  private readonly workspaces = toSignal(this.workspaces$ ?? of([]), { initialValue: [] });
  private readonly eventView = createEventViews(inject(WEBHOOK_EVENT_TEXTS));

  readonly webhooks = input.required<readonly Webhook[]>();
  readonly hasNext = input(false);
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly saving = input(false);
  /** Whether a bulk action is running. */
  readonly busy = input(false);
  readonly query = model('');
  readonly page = model(1);
  readonly pageSize = model.required<number>();
  readonly selected = model<readonly string[]>([]);

  readonly added = output<void>();
  readonly refreshed = output<void>();
  readonly actionChosen = output<{ webhook: Webhook; action: WebhookAction }>();
  readonly bulkChosen = output<WebhookBulkKind>();

  protected readonly title = $localize`:@@featureNotifications-title:Webhooks`;
  protected readonly addLabel = $localize`:@@featureNotifications-addWebhookTitle:Add webhook`;
  protected readonly searchPlaceholder = $localize`:@@featureNotifications-searchPlaceholder:Search webhooks`;
  protected readonly testLabel = $localize`:@@featureNotifications-testWebhookTitle:Send test delivery`;
  protected readonly enableLabel = $localize`:@@featureNotifications-enable:Enable`;
  protected readonly disableLabel = $localize`:@@featureNotifications-disable:Disable`;
  protected readonly deleteLabel = $localize`:@@sharedDataList-delete:Delete`;
  protected readonly canTest = computed(() =>
    this.webhooks().some(({ id, enabled }) => enabled && this.selected().includes(id)),
  );
  /** Not sortable: the server orders the pages (newest first), sorting one page would mislead. */
  protected readonly columns: FpcTableColumn<Webhook>[] = [
    {
      id: 'state',
      sortable: false,
      label: $localize`:@@featureNotifications-colState:State`,
      type: 'state',
      state: webhookStateLabel,
    },
    {
      id: 'name',
      sortable: false,
      label: $localize`:@@featureNotifications-nameLabel:Name`,
      value: (webhook) => webhook.name,
      required: true,
      priority: 1,
    },
    {
      id: 'url',
      sortable: false,
      label: $localize`:@@featureNotifications-urlLabel:URL`,
      value: (webhook) => webhook.url,
      priority: 1,
    },
    {
      id: 'method',
      sortable: false,
      label: $localize`:@@featureNotifications-colMethod:Method`,
      value: (webhook) => webhook.httpMethod,
      priority: 3,
      width: '6rem',
    },
    ...(this.workspaces$
      ? [
          {
            id: 'workspace',
            sortable: false,
            label: $localize`:@@featureNotifications-colClient:Client`,
            value: (webhook: Webhook) => this.workspaceName(webhook.clientId),
            priority: 2,
          } satisfies FpcTableColumn<Webhook>,
        ]
      : []),
    {
      id: 'events',
      sortable: false,
      label: $localize`:@@featureNotifications-colEvents:Events`,
      value: (webhook) => webhook.subscribedEvents.length,
      align: 'end',
      priority: 2,
    },
    {
      id: 'updated',
      sortable: false,
      label: $localize`:@@featureNotifications-colUpdated:Updated`,
      value: (webhook) => webhook.updatedAt,
      priority: 3,
    },
  ];

  protected readonly rowMenu = ({ enabled }: Webhook): FpcMenuItem[] => [
    { id: 'deliveries', label: $localize`:@@sharedDataList-deliveries:Deliveries`, icon: 'list-ul' },
    { id: 'test', label: $localize`:@@sharedDataList-test:Test`, icon: 'lightning', disabled: !enabled },
    { id: 'edit', label: $localize`:@@sharedDataList-edit:Edit`, icon: 'pencil' },
    { id: 'rotate-secret', label: $localize`:@@featureNotifications-rotateSecret:Rotate signing secret`, icon: 'key' },
    enabled
      ? { id: 'disable', label: this.disableLabel, icon: 'pause-circle' }
      : { id: 'enable', label: this.enableLabel, icon: 'play-circle' },
    fpcCopyIdMenuItem($localize`:@@sharedDataList-copyId:Copy ID`),
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
  ];

  protected choose(webhook: Webhook, action: string): void {
    this.actionChosen.emit({ webhook, action: action as WebhookAction });
  }

  /** Names of the events, one per line. */
  protected eventNames({ subscribedEvents }: Webhook): string {
    return subscribedEvents.map((type) => this.eventView(type).label).join('\n');
  }

  private workspaceName(id: string | null | undefined): string {
    if (!id) return $localize`:@@featureNotifications-allClients:All clients`;

    const name = this.workspaces()
      .find((workspace) => workspace.id === id)
      ?.label.trim();

    return name || $localize`:@@featureNotifications-clientUnavailable:N/A`;
  }
}
