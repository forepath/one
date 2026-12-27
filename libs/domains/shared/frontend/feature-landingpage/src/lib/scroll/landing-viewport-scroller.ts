import { DOCUMENT, ViewportScroller } from '@angular/common';
import { inject, Injectable } from '@angular/core';

/** Height of the sticky page header (px): sections stop below it. */
const HEADER_OFFSET = 80;

/**
 * Scroller of the landing pages (see `provideLandingScroll`). Another page opens at its top or section at once: a
 * smooth scroll across the old and the new page is cut off by any wheel or touch input and then never arrives. Within
 * a page, links still scroll smoothly.
 */
@Injectable()
export class LandingViewportScroller extends ViewportScroller {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;

  private offset: () => [number, number] = () => [0, HEADER_OFFSET];
  private scrolledPath = this.window?.location?.pathname;

  setOffset(offset: [number, number] | (() => [number, number])): void {
    this.offset = typeof offset === 'function' ? offset : () => offset;
  }

  getScrollPosition(): [number, number] {
    return [this.window?.scrollX ?? 0, this.window?.scrollY ?? 0];
  }

  /** Exact position: the offset is only for sections (it moved a page restored with "back" by the header height). */
  scrollToPosition([left, top]: [number, number], options?: ScrollOptions): void {
    this.scroll(left, top, options);
  }

  scrollToAnchor(anchor: string, options?: ScrollOptions): void {
    const element = this.document.getElementById(anchor) ?? this.document.getElementsByName(anchor)[0];

    if (element) {
      const { top } = element.getBoundingClientRect();

      this.scroll(0, top + this.getScrollPosition()[1] - this.offset()[1], options);
    }
  }

  setHistoryScrollRestoration(scrollRestoration: 'auto' | 'manual'): void {
    if (this.window?.history?.scrollRestoration) {
      this.window.history.scrollRestoration = scrollRestoration;
    }
  }

  private scroll(left: number, top: number, options?: ScrollOptions): void {
    if (!this.window?.scrollTo) {
      return;
    }

    const path = this.window.location.pathname;
    const samePage = path === this.scrolledPath;

    this.scrolledPath = path;
    this.window.scrollTo({
      left,
      top: Math.max(top, 0),
      behavior: options?.behavior ?? (samePage && !this.prefersReducedMotion() ? 'smooth' : 'instant'),
    });
  }

  private prefersReducedMotion(): boolean {
    return this.window?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }
}
