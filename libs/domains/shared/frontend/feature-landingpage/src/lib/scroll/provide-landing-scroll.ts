import { DOCUMENT, ViewportScroller } from '@angular/common';
import {
  DestroyRef,
  type EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  NgZone,
  provideEnvironmentInitializer,
} from '@angular/core';
import { NavigationEnd, NavigationStart, Router, Scroll } from '@angular/router';

import { LandingViewportScroller } from './landing-viewport-scroller';

/**
 * Scroll behavior of the landing pages; use it with `withInMemoryScrolling({ anchorScrolling: 'enabled',
 * scrollPositionRestoration: 'enabled' })`.
 *
 * With hydration, the router (Angular 22 and later) drops every scroll until the app is stable once, i.e. while a
 * request or timer of the first page is still pending. A link clicked before that opened the next page in the middle.
 * Those navigations are scrolled here instead.
 */
export function provideLandingScroll(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: ViewportScroller, useClass: LandingViewportScroller },
    provideEnvironmentInitializer(() => {
      const window = inject(DOCUMENT).defaultView;

      if (window?.requestAnimationFrame) {
        scrollWhenRouterDoesNot(window);
      }
    }),
  ]);
}

function scrollWhenRouterDoesNot(window: Window): void {
  const router = inject(Router);
  const scroller = inject(ViewportScroller);
  const zone = inject(NgZone);
  let started = false;
  let linkFollowed = false;
  let waiting: number | null = null;
  const subscription = router.events.subscribe((event) => {
    if (event instanceof NavigationStart) {
      // The first navigation is the page load itself: the browser positions it.
      linkFollowed = started && event.navigationTrigger === 'imperative';
      started = true;
      waiting = null;
    } else if (event instanceof Scroll) {
      waiting = null;
    } else if (event instanceof NavigationEnd && linkFollowed) {
      const { id, urlAfterRedirects } = event;

      waiting = id;
      // The router reports its scroll after a timeout or frame, whichever is first: look after both.
      zone.runOutsideAngular(() =>
        window.requestAnimationFrame(() =>
          window.setTimeout(() => {
            if (waiting !== id) {
              return;
            }

            const { fragment } = router.parseUrl(urlAfterRedirects);

            waiting = null;

            if (fragment) {
              scroller.scrollToAnchor(fragment);
            } else {
              scroller.scrollToPosition([0, 0]);
            }
          }),
        ),
      );
    }
  });

  inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
}
