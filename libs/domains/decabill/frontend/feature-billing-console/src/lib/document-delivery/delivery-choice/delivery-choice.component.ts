import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FpcFormCheckComponent, FpcFormCheckGroupComponent } from '@forepath/shared/frontend/ui-components';

/** How a document goes out: emailed, posted as a letter (postal provider) or not sent yet. */
export type DeliveryChoice = 'email' | 'letter' | 'none';

/**
 * Delivery channel of a document send (send dialogs) or of a finalizing action (issue, void, archive, bill time).
 * Letters are offered only when the tenant has a postal provider configured; finalizing actions also offer "don't send
 * yet" (the document can be sent or marked as sent later).
 */
@Component({
  selector: 'framework-delivery-choice',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcFormCheckGroupComponent, FpcFormCheckComponent],
  templateUrl: './delivery-choice.component.html',
})
export class DeliveryChoiceComponent {
  /** Radio group name and id prefix (unique per page). */
  readonly idPrefix = input('deliveryChoice');
  readonly postalAvailable = input(false);
  /** Offer "don't send yet" (finalizing actions). */
  readonly allowNone = input(false);
  readonly value = model<DeliveryChoice>('email');

  readonly showSpoolHint = computed(() => this.value() !== 'none');
}
