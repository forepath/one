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
  styles: [
    '.order-type__card { cursor: pointer; transition: border-color 0.15s ease-in-out; }',
    '.order-type__card:hover, .order-type__card:focus-visible { border-color: var(--bs-primary) !important; }',
    '.order-type__card--disabled { cursor: default; }',
    '.order-type__card--disabled .order-type__icon, .order-type__card--disabled .fw-semibold { opacity: 0.65; }',
    '.order-type__card--disabled:hover { border-color: var(--bs-border-color) !important; }',
    '.order-type__icon { font-size: 2rem; line-height: 1; color: var(--bs-secondary-color); }',
  ],
  template: `
    <fpc-modal [(open)]="open" size="lg" [title]="title">
      <div class="row row-cols-1 row-cols-sm-2 g-3" data-testid="order-type-choices">
        <div class="col">
          <div
            class="order-type__card card h-100 border"
            role="button"
            tabindex="0"
            [attr.aria-label]="servicesTitle"
            (click)="choose('services')"
            (keydown.enter)="choose('services')"
            (keydown.space)="$event.preventDefault(); choose('services')"
            data-testid="order-type-services"
          >
            <div class="card-body d-flex flex-column align-items-center justify-content-center text-center gap-2 p-4">
              <i class="order-type__icon bi bi-hdd-stack" aria-hidden="true"></i>
              <div class="fw-semibold">{{ servicesTitle }}</div>
              <p class="small text-body-secondary mb-0" i18n="@@featureOrderType-subscriptionsHint">
                Plans billed per period or once, configured in the order wizard.
              </p>
            </div>
          </div>
        </div>
        <div class="col">
          <div
            class="order-type__card card h-100 border"
            [class.order-type__card--disabled]="!goodsAvailable()"
            role="button"
            [attr.tabindex]="goodsAvailable() ? 0 : -1"
            [attr.aria-disabled]="goodsAvailable() ? null : 'true'"
            [attr.aria-label]="goodsTitle"
            (click)="choose('goods')"
            (keydown.enter)="choose('goods')"
            (keydown.space)="$event.preventDefault(); choose('goods')"
            data-testid="order-type-goods"
          >
            <div class="card-body d-flex flex-column align-items-center justify-content-center text-center gap-2 p-4">
              <i class="order-type__icon bi bi-bag" aria-hidden="true"></i>
              <div class="fw-semibold">{{ goodsTitle }}</div>
              @if (goodsAvailable()) {
                <p class="small text-body-secondary mb-0" i18n="@@featureOrderType-goodsHint">
                  Articles from the shop, delivered to your address.
                </p>
              } @else {
                <p class="small text-body-secondary mb-0" i18n="@@featureOrderType-goodsNeedsAddress">
                  Add a delivery address to order goods.
                </p>
                <fpc-button
                  class="mt-2"
                  variant="primary"
                  size="sm"
                  (clicked)="manageAddresses()"
                  data-testid="order-type-addresses"
                >
                  <span i18n="@@featureOrderType-manageAddresses">Manage delivery addresses</span>
                </fpc-button>
              }
            </div>
          </div>
        </div>
      </div>
    </fpc-modal>
  `,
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
