import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FpcAlertComponent } from '@forepath/shared/frontend/ui-components';

/** A new signing secret, which is shown once. */
@Component({
  selector: 'shared-webhook-secret',
  imports: [FpcAlertComponent],
  templateUrl: './webhook-secret.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebhookSecretComponent {
  readonly secret = input.required<string>();
}
