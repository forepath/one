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
} from '@angular/core';

import { FpcLaneHeaderComponent } from '../lane-header/lane-header.component';

/**
 * One section of an `fpc-panel-grid`: a chart, table or other statistic. The title bar is the
 * regular `fpc-lane-header` (project trailing controls such as a search field with
 * `fpcPanelActions`). The body is padded for charts; use `flush` for edge-to-edge tables. Content
 * marked `fpcPanelFooter` renders in a bottom row (e.g. pagination); `fpcPanelTitlePrefix` goes before the title (e.g. a
 * source badge).
 *
 * Buttons in the title bar look the same everywhere: `iconOnly` with a title, filled, `secondary` for neutral actions,
 * `primary` for the main one and `danger` for destructive ones; neighbours share an `fpc-button-group`.
 */
@Component({
  selector: 'fpc-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcLaneHeaderComponent],
  host: {
    class: 'fpc-panel',
    '[class.fpc-panel--flush]': 'flush()',
    '[class.fpc-panel--scroll]': 'scroll()',
    '[style.--fpc-panel-span]': 'resolvedSpan()',
  },
  templateUrl: './panel.component.html',
  styleUrl: './panel.component.scss',
})
export class FpcPanelComponent {
  readonly title = input('');
  /** Columns to span inside `fpc-panel-grid` (lg and up). */
  readonly span = input(1);
  /** Drop body padding, e.g. for tables that should reach the panel edges. */
  readonly flush = input(false, { transform: booleanAttribute });
  /**
   * The body is the panel's scroll container in both axes (wide tables scroll sideways inside it, their
   * sticky head / foot stick to it). Height: the panel's flex share (`flex-grow-1 min-h-0` on the host)
   * or `--fpc-panel-scroll-max-height`; drop `.table-responsive` wrappers.
   */
  readonly scroll = input(false, { transform: booleanAttribute });

  protected readonly resolvedSpan = computed(() => Math.min(12, Math.max(1, Math.round(this.span()))));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    // Publish the header height so nested panels stick below this header (see `--fpc-panel-sticky-top`). A header
    // that appears or changes height also resizes the host, so observing the host is enough.
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;

      let published = '';
      const observer = new ResizeObserver(() => {
        const height = `${host.querySelector<HTMLElement>(':scope > .fpc-panel__header')?.offsetHeight ?? 0}px`;

        if (height !== published) {
          published = height;
          host.style.setProperty('--fpc-panel-header-height', height);
        }
      });

      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
