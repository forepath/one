import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { WebhookInput } from '@forepath/notification-delivery-api';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { WEBHOOK_WORKSPACES } from '../../constants/webhooks.tokens';
import { isWebhookFormValid, toWebhookForm, toWebhookInput } from '../../utils/webhook-form.utils';
import { WebhookFormComponent } from '../webhook-form/webhook-form.component';
import { WebhookSecretComponent } from '../webhook-secret/webhook-secret.component';

/** A new webhook. After saving, it shows the signing secret. */
@Component({
  selector: 'shared-webhook-create-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    WebhookFormComponent,
    WebhookSecretComponent,
  ],
  templateUrl: './webhook-create-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebhookCreateModalComponent {
  private readonly hasWorkspaces = inject(WEBHOOK_WORKSPACES) !== null;

  readonly eventTypes = input.required<readonly string[]>();
  readonly eventsLoading = input(false);
  readonly saving = input(false);
  readonly error = input<string | null>(null);
  readonly signingSecret = input<string | null>(null);

  readonly saved = output<WebhookInput>();
  readonly closed = output<void>();

  protected readonly form = signal(toWebhookForm(null));
  protected readonly isValid = computed(() => isWebhookFormValid(this.form(), false));

  protected save(): void {
    if (this.isValid()) this.saved.emit(toWebhookInput(this.form(), this.hasWorkspaces));
  }
}
