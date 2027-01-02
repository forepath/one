import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { WebhookAuthType, WebhookHttpMethod } from '@forepath/notification-delivery-api';
import {
  FpcCheckPickerComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormTextDirective,
  FpcItemCardComponent,
  FpcLabelComponent,
} from '@forepath/shared/frontend/ui-components';

import { WEBHOOK_EVENT_TEXTS, WEBHOOK_WORKSPACES } from '../../constants/webhooks.tokens';
import type { WebhookFormValue } from '../../types/webhooks.types';
import { createEventViews, toEventPickerItem } from '../../utils/webhook-event-views.utils';
import { needsAuthHeader, needsAuthValue } from '../../utils/webhook-form.utils';

/** The fields of a webhook, for new ones and for changes. */
@Component({
  selector: 'shared-webhook-form',
  imports: [
    FormsModule,
    FpcCheckPickerComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormTextDirective,
    FpcItemCardComponent,
    FpcLabelComponent,
  ],
  templateUrl: './webhook-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebhookFormComponent {
  private readonly workspaces$ = inject(WEBHOOK_WORKSPACES);
  private readonly eventView = createEventViews(inject(WEBHOOK_EVENT_TEXTS));

  readonly value = model.required<WebhookFormValue>();
  readonly idPrefix = input.required<string>();
  readonly eventTypes = input.required<readonly string[]>();
  readonly eventsLoading = input(false);
  readonly disabled = input(false);
  /** Whether a secret is stored, which then may stay. */
  readonly hasAuthValue = input(false);

  /** `null` when the application has no workspaces. */
  protected readonly workspaces = this.workspaces$
    ? toSignal(this.workspaces$, { initialValue: [] })
    : (): null => null;
  protected readonly events = computed(() => this.eventTypes().map((type) => toEventPickerItem(this.eventView(type))));
  protected readonly WebhookHttpMethod = WebhookHttpMethod;
  protected readonly WebhookAuthType = WebhookAuthType;
  protected readonly needsAuthHeader = needsAuthHeader;
  protected readonly needsAuthValue = needsAuthValue;
  protected readonly keepAuthValuePlaceholder = $localize`:@@featureNotifications-authValueKeepPlaceholder:Leave empty to keep current`;
  protected readonly eventSearchPlaceholder = $localize`:@@featureNotifications-eventSearchPlaceholder:Search events`;
  protected readonly eventNoMatchesText = $localize`:@@featureNotifications-noMatchingEvents:No events match your search`;
  protected readonly allEventsAriaLabel = $localize`:@@featureNotifications-allEventsAriaLabel:All events`;

  protected change(change: Partial<WebhookFormValue>): void {
    this.value.update((value) => ({ ...value, ...change }));
  }
}
