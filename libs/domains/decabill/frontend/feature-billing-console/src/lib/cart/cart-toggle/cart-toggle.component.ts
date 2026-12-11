import { ChangeDetectionStrategy, Component, LOCALE_ID, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CartFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcBadgeComponent, FpcButtonComponent, fpcPlural } from '@forepath/shared/frontend/ui-components';

import { CART_PANEL_ID } from '../cart-panel/cart-panel.component';

/** Top-bar toggle of the cart sidebar: a chip like the customer number with a cart, the number of lines on its corner. */
@Component({
  selector: 'framework-cart-toggle',
  standalone: true,
  imports: [FpcBadgeComponent, FpcButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cart-toggle.component.html',
  styleUrl: './cart-toggle.component.scss',
})
export class CartToggleComponent {
  private readonly facade = inject(CartFacade);
  private readonly locale = inject(LOCALE_ID);

  protected readonly panelId = CART_PANEL_ID;
  protected readonly open = toSignal(this.facade.panelOpen$, { initialValue: false });
  protected readonly count = toSignal(this.facade.count$, { initialValue: 0 });
  /** Large numbers stay compact in the bar. */
  protected readonly countText = computed(() => (this.count() > 99 ? '99+' : String(this.count())));
  protected readonly title = computed(() =>
    this.count() > 0
      ? fpcPlural(
          this.count(),
          {
            one: $localize`:@@featureCart-toggleTitleOne:Cart: {count} item`,
            other: $localize`:@@featureCart-toggleTitleOther:Cart: {count} items`,
          },
          this.locale,
        )
      : $localize`:@@featureCart-toggleTitleNone:Cart: empty`,
  );

  protected toggle(): void {
    this.facade.toggle();
  }
}
