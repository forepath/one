import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  PLATFORM_ID,
} from '@angular/core';

/**
 * Full-width grid of `fpc-panel`s (charts, tables) separated by hairlines, the same way
 * `fpc-summary-bar` separates its cards: no outer frame, no gutters, an outer bottom edge when
 * `bordered`. Panels can span several columns. Below the lg breakpoint every panel takes a full
 * row, since charts need the width. With `fill`, the grid takes the remaining height of its flex
 * column parent (e.g. a page's scroll area) and its rows share it, so a panel showing an empty
 * state stretches like a page-level one. With `stretchLast` (list views like the add-on tabs: a few panels, the last
 * one a list), the grid fills its scroll area and only the last panel takes the remaining height: a nested table in it
 * fills the panel, and its empty state is the stacked one, centred in the free space.
 */
@Component({
  selector: 'fpc-panel-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fpc-panel-grid',
    '[class.fpc-panel-grid--bordered]': 'bordered()',
    '[class.fpc-panel-grid--fill]': 'fill()',
    '[class.fpc-panel-grid--stretch-last]': 'stretchLast()',
    '[class.fpc-panel-grid--fixed-rows]': 'rowHeight() !== null',
    '[style.--fpc-panel-grid-columns]': 'resolvedColumns()',
    '[style.--fpc-panel-grid-row-height]': 'rowHeight()',
  },
  templateUrl: './panel-grid.component.html',
  styleUrl: './panel-grid.component.scss',
})
export class FpcPanelGridComponent {
  readonly columns = input(2);
  readonly bordered = input(true, { transform: booleanAttribute });
  /** Grow into the remaining height of a flex column parent; rows share the extra space. */
  readonly fill = input(false, { transform: booleanAttribute });
  /** Fill the scroll area; only the last panel grows into the remaining height (no effect while the content is taller). */
  readonly stretchLast = input(false, { transform: booleanAttribute });
  /** Fixed height of the implicit rows (`120px`; panels span rows with `grid-row`), `null`: content height. */
  readonly rowHeight = input<string | null>(null);

  protected readonly resolvedColumns = computed(() => Math.min(12, Math.max(1, Math.round(this.columns()))));

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    const destroyRef = inject(DestroyRef);

    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }

    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') {
        return;
      }

      let frame: number | null = null;
      const schedule = () => {
        if (frame === null) {
          frame = requestAnimationFrame(() => {
            frame = null;
            this.stretchLastPanel();
          });
        }
      };
      const grid = this.host.nativeElement.querySelector(':scope > .fpc-panel-grid__grid');
      const resize = new ResizeObserver(schedule);
      const mutations = new MutationObserver(schedule);

      resize.observe(this.host.nativeElement);

      if (grid) {
        resize.observe(grid);
        mutations.observe(grid, { childList: true });
      }

      destroyRef.onDestroy(() => {
        resize.disconnect();
        mutations.disconnect();

        if (frame !== null) {
          cancelAnimationFrame(frame);
        }
      });
    });
  }

  /** The last panel's minimum height = the free height below its top, down to the bottom of the scroll area. */
  private stretchLastPanel(): void {
    const host = this.host.nativeElement;
    const grid = host.querySelector<HTMLElement>(':scope > .fpc-panel-grid__grid');
    const panels = grid
      ? Array.from(grid.children).filter((child): child is HTMLElement => child instanceof HTMLElement)
      : [];
    const last = panels[panels.length - 1];

    for (const panel of panels) {
      if (panel !== last && panel.style.minHeight) {
        panel.style.minHeight = '';
      }
    }

    if (!last) {
      return;
    }

    if (!this.stretchLast()) {
      last.style.minHeight = '';

      return;
    }

    last.style.minHeight = '';

    // Free height: from the last panel's top to the bottom of the scroll area around the grid (its parent), so it
    // does not depend on percentage heights resolving.
    const area = host.parentElement ?? host;
    const free = Math.floor(area.getBoundingClientRect().bottom - last.getBoundingClientRect().top);

    last.style.minHeight = free > 0 ? `${free}px` : '';
  }
}
