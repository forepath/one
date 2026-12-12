import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  NgZone,
} from '@angular/core';
import {
  IDENTITY_AUTH_ENVIRONMENT,
  isAuthMascotVisible,
  type IdentityAuthEnvironment,
} from '@forepath/identity/frontend';
import { SharedHeroMascotComponent } from '@forepath/shared/frontend/feature-landingpage/branding';

import { resolveAuthBrand } from '../auth-brand/auth-brand';

/**
 * The product's brand character on the public auth pages (login, registration, password reset and
 * the like), like the landing footers' one: peeking up from the bottom edge of the form column, centred
 * under it, and pulling itself up while the pointer is near it (this block is its hover area; always up
 * without hover). Hidden with `authentication.layout.showMascot: false`.
 *
 * Place it once per page as the last child of the `fpc-section-row` marked `data-hero-mascot-track`
 * (so its eyes follow the pointer over the whole page). It is positioned on the row, which does not
 * scroll, so it stays on the column's bottom edge; the form column keeps room for it at its end (and
 * as much at its start from md up, so a form that fits stays centred), so a scrolling form ends clear
 * of it. While a scrolling form column is not at its end, the character waits out of sight below the
 * edge and comes in once the reader has scrolled all the way down.
 */
@Component({
  selector: 'identity-auth-mascot',
  standalone: true,
  imports: [SharedHeroMascotComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', 'data-hero-mascot-area': '' },
  templateUrl: './auth-mascot.component.html',
  styleUrl: './auth-mascot.component.scss',
})
export class IdentityAuthMascotComponent {
  private readonly environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);

  protected readonly brand = isAuthMascotVisible(this.environment.authLayout)
    ? resolveAuthBrand(this.environment.productName)
    : null;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const zone = inject(NgZone);
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const column = host.parentElement?.querySelector<HTMLElement>(':scope > .section__column--form');

      if (!this.brand || !column) {
        return;
      }

      // Away while the column scrolls and its end (within a pixel or two of rounding) is not reached.
      const update = () => {
        const scrolls = column.scrollHeight - column.clientHeight > 2;
        const atEnd = column.scrollHeight - column.clientHeight - column.scrollTop <= 2;

        host.classList.toggle('identity-auth-mascot--away', scrolls && !atEnd);
      };
      // The column's size and its content's (a narrower window, a message above the form) change
      // whether it scrolls at all.
      const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;

      zone.runOutsideAngular(() => {
        column.addEventListener('scroll', update, { passive: true });
        resizeObserver?.observe(column);
        Array.from(column.children).forEach((child) => resizeObserver?.observe(child));
      });
      update();

      destroyRef.onDestroy(() => {
        column.removeEventListener('scroll', update);
        resizeObserver?.disconnect();
      });
    });
  }
}
