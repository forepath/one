import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Webhook } from '@forepath/notification-delivery-api';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcDatePipe,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { DEFAULT_OVERLAP_HOURS, OVERLAP_OPTIONS } from '../../labels/secret-overlap.labels';
import type { RevealedSecret } from '../../types/webhooks.types';
import { WebhookSecretComponent } from '../webhook-secret/webhook-secret.component';

/** Replaces the signing secret and shows the new one. */
@Component({
  selector: 'shared-webhook-rotate-secret-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDatePipe,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    WebhookSecretComponent,
  ],
  templateUrl: './webhook-rotate-secret-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebhookRotateSecretModalComponent {
  readonly webhook = input.required<Webhook>();
  readonly revealed = input<RevealedSecret | null>(null);
  readonly saving = input(false);
  readonly error = input<string | null>(null);

  /** Hours that the previous secret stays valid. */
  readonly rotated = output<number>();
  readonly closed = output<void>();

  protected readonly title = $localize`:@@featureNotifications-rotateSecret:Rotate signing secret`;
  protected readonly options = OVERLAP_OPTIONS;
  protected readonly overlapHours = signal(DEFAULT_OVERLAP_HOURS);
  protected readonly isCopied = signal(false);

  protected async copy(secret: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(secret);
      this.isCopied.set(true);
    } catch {
      this.isCopied.set(false);
    }
  }
}
