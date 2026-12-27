import { ViewportScroller } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withInMemoryScrolling } from '@angular/router';

import { provideLandingScroll } from './provide-landing-scroll';

@Component({ template: '' })
class PageComponent {}

const scrollTo = jest.fn();
const routes = [
  { path: '', component: PageComponent },
  { path: 'pricing', component: PageComponent },
];
const settled = () => new Promise((resolve) => setTimeout(resolve, 60));

describe('provideLandingScroll', () => {
  beforeEach(() => {
    scrollTo.mockReset();
    window.scrollTo = scrollTo;
    window.history.replaceState(null, '', '/');
  });

  describe('scroller', () => {
    let scroller: ViewportScroller;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [provideRouter([]), provideLandingScroll()] });
      scroller = TestBed.inject(ViewportScroller);
    });

    afterEach(() => document.getElementById('builder')?.remove());

    it('scrolls smoothly within a page and at once to another page', () => {
      scroller.scrollToPosition([0, 0]);
      window.history.pushState(null, '', '/pricing');
      scroller.scrollToPosition([0, 0]);
      scroller.scrollToPosition([0, 0]);

      expect(scrollTo.mock.calls.map(([options]) => options.behavior)).toEqual(['smooth', 'instant', 'smooth']);
    });

    it('restores a position exactly, the way the router asks for it', () => {
      scroller.scrollToPosition([0, 1500], { behavior: 'instant' });

      expect(scrollTo).toHaveBeenCalledWith({ left: 0, top: 1500, behavior: 'instant' });
    });

    it('stops at a section below the header and ignores unknown sections', () => {
      const section = document.body.appendChild(document.createElement('section'));

      section.id = 'builder';
      section.getBoundingClientRect = () => ({ top: 700 }) as DOMRect;

      scroller.scrollToAnchor('builder');
      scroller.scrollToAnchor('unknown"]');

      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith({ left: 0, top: 620, behavior: 'smooth' });
    });
  });

  describe('navigation', () => {
    const start = async (routerScrolls: boolean) => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter(
            routes,
            ...(routerScrolls
              ? [withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' })]
              : []),
          ),
          provideLandingScroll(),
        ],
      });

      const router = TestBed.inject(Router);

      await router.navigateByUrl('/');
      await settled();
      scrollTo.mockReset();

      return router;
    };

    it('opens another page at its top although the router does not scroll', async () => {
      const router = await start(false);

      await router.navigateByUrl('/pricing');
      await settled();

      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    });

    it('opens another page at its section although the router does not scroll', async () => {
      const router = await start(false);
      const toAnchor = jest.spyOn(TestBed.inject(ViewportScroller), 'scrollToAnchor');

      await router.navigateByUrl('/pricing#plans');
      await settled();

      expect(toAnchor).toHaveBeenCalledWith('plans');
      expect(scrollTo).not.toHaveBeenCalled();
    });
  });
});
