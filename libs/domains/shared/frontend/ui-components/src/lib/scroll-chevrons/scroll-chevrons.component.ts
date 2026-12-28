import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EnvironmentProviders,
  inject,
  InjectionToken,
  input,
  makeEnvironmentProviders,
  signal,
} from '@angular/core';

import {
  fpcScrollColumnTarget,
  fpcScrollEdges,
  fpcScrollItemExtent,
  fpcScrollToLeft,
  FPC_SCROLL_CHEVRON_PX,
} from '../scroll-overflow/scroll-overflow';

/** Tooltips of `fpc-scroll-chevrons`; provide them once per app (localized) with `provideFpcScrollChevronsLabels()`. */
export interface FpcScrollChevronsLabels {
  previous: string;
  next: string;
}

const DEFAULT_SCROLL_CHEVRONS_LABELS: FpcScrollChevronsLabels = { previous: 'Scroll left', next: 'Scroll right' };

export const FPC_SCROLL_CHEVRONS_LABELS = new InjectionToken<FpcScrollChevronsLabels>('FPC_SCROLL_CHEVRONS_LABELS', {
  providedIn: 'root',
  factory: () => DEFAULT_SCROLL_CHEVRONS_LABELS,
});

/** App-wide (localized) tooltips of the scroll chevrons, e.g. in `app.config.ts` with `$localize`. */
export function provideFpcScrollChevronsLabels(labels: Partial<FpcScrollChevronsLabels>): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: FPC_SCROLL_CHEVRONS_LABELS, useValue: { ...DEFAULT_SCROLL_CHEVRONS_LABELS, ...labels } },
  ]);
}

/**
 * Overflow chevrons of a one-line row that scrolls sideways (tab bars, the consoles' legal bar), as at the ends of the
 * data tables' head: each shows only while there is more that way and reveals the next cut-off item per click.
 *
 * Put it next to the scrolling element (`target`, class `fpc-scroll-row`) inside a positioned frame; `itemSelector`
 * finds the row's items. The fade behind the chevrons takes `--fpc-scroll-chevrons-bg` (default: the body colour).
 * A pointer convenience only: hidden from assistive technology and out of the tab order, since keyboard focus already
 * scrolls a clipped item into view.
 */
@Component({
  selector: 'fpc-scroll-chevrons',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scroll-chevrons.component.html',
  styleUrl: './scroll-chevrons.component.scss',
})
export class FpcScrollChevronsComponent {
  readonly target = input.required<HTMLElement>();
  readonly itemSelector = input.required<string>();

  protected readonly labels = inject(FPC_SCROLL_CHEVRONS_LABELS);
  protected readonly moreStart = signal(false);
  protected readonly moreEnd = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const target = this.target();
      const measure = () => this.measure();
      const mutations = new MutationObserver(measure);
      const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);

      measure();
      target.addEventListener('scroll', measure, { passive: true });
      mutations.observe(target, { subtree: true, childList: true, characterData: true });
      resize?.observe(target);
      // Labels widen once the web fonts are in.
      void target.ownerDocument.fonts?.ready.then(measure);
      destroyRef.onDestroy(() => {
        target.removeEventListener('scroll', measure);
        mutations.disconnect();
        resize?.disconnect();
      });
    });
  }

  /** Updates which chevrons show from the row's scroll position. */
  measure(): void {
    const { overflowing, atStart, atEnd } = fpcScrollEdges(this.target());

    this.moreStart.set(overflowing && !atStart);
    this.moreEnd.set(overflowing && !atEnd);
  }

  /** Reveals the next cut-off item that way, clear of the chevron at that end. */
  protected page(direction: -1 | 1): void {
    const target = this.target();
    const items = Array.from(target.querySelectorAll<HTMLElement>(this.itemSelector())).map((item) =>
      fpcScrollItemExtent(target, item),
    );

    fpcScrollToLeft(
      target,
      fpcScrollColumnTarget(target, items, direction, FPC_SCROLL_CHEVRON_PX, FPC_SCROLL_CHEVRON_PX),
      true,
    );
  }
}
