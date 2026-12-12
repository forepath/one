import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import { FpcButtonComponent, FpcModalComponent } from '@forepath/shared/frontend/ui-components';

/** What the order type chooser opens. */
export type OrderTypeChoice = 'services' | 'goods' | 'deliveryAddresses';

/**
 * "What would you like to order?": the entry point of the dashboard's order button. Subscriptions open the plan order
 * wizard, goods the article catalog (both add to the cart). Goods need a delivery address first: the card is then
 * disabled and offers to manage the addresses instead.
 */
@Component({
  selector: 'framework-order-type-modal',
  standalone: true,
  imports: [FpcModalComponent, FpcButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './order-type-modal.component.scss',
  templateUrl: './order-type-modal.component.html',
})
export class OrderTypeModalComponent {
  readonly open = model(false);
  /** Goods can be ordered (billing profile and a default delivery address are complete). */
  readonly goodsAvailable = input(false);

  readonly services = output<void>();
  readonly goods = output<void>();
  readonly deliveryAddresses = output<void>();

  readonly title = $localize`:@@featureOrderType-title:What would you like to order?`;
  readonly servicesTitle = $localize`:@@featureOrderType-subscriptions:Subscriptions`;
  readonly goodsTitle = $localize`:@@featureOrderType-goods:Goods`;

  choose(kind: 'services' | 'goods'): void {
    if (kind === 'goods' && !this.goodsAvailable()) {
      return;
    }

    this.open.set(false);

    if (kind === 'services') {
      this.services.emit();
    } else {
      this.goods.emit();
    }
  }

  manageAddresses(): void {
    this.open.set(false);
    this.deliveryAddresses.emit();
  }
}
