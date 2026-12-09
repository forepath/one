import { ChangeDetectionStrategy, Component, LOCALE_ID, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CartFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcBadgeComponent, FpcButtonComponent, fpcPlural } from '@forepath/shared/frontend/ui-components';

import { CART_PANEL_ID } from './cart-panel.component';

/** Top-bar toggle of the cart sidebar: a cart with the number of lines as a badge (left of the to-dos bulb). */
@Component({
  selector: 'framework-cart-toggle',
  standalone: true,
  imports: [FpcBadgeComponent, FpcButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-button
      variant="link"
      size="sm"
      class="fpc-top-bar__action cart-toggle"
      [class.active]="open()"
      [title]="title()"
      [ariaLabel]="title()"
      [ariaPressed]="open()"
      [ariaControls]="panelId"
      (clicked)="toggle()"
      data-testid="top-bar-cart"
    >
      <i class="bi bi-cart3" aria-hidden="true"></i>
      @if (count() > 0) {
        <fpc-badge [pill]="true" size="sm" color="primary" data-testid="top-bar-cart-count">{{
          countText()
        }}</fpc-badge>
      }
    </fpc-button>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
      }

      /* No inline padding: next to the To-dos toggle it would add up, so the visible gaps come from the bar only. */
      :host ::ng-deep .cart-toggle .fpc-button__btn {
        padding-inline: 0;
      }

      :host ::ng-deep .cart-toggle .fpc-button__content {
        display: inline-flex;
        align-items: center;
        gap: 0.375rem;
      }
    `,
  ],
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
