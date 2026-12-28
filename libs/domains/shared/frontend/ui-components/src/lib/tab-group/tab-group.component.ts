import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  untracked,
  viewChild,
} from '@angular/core';

import { FpcScrollChevronsComponent } from '../scroll-chevrons/scroll-chevrons.component';
import {
  FPC_SCROLL_CHEVRON_PX,
  fpcScrollItemExtent,
  fpcScrollRevealTarget,
  fpcScrollToLeft,
} from '../scroll-overflow/scroll-overflow';
import { FpcTabComponent } from '../tab/tab.component';

/**
 * Renders a tab bar for the projected `fpc-tab` children and keeps exactly one of them active.
 * Falls back to the first enabled tab when `activeId` is unset or invalid.
 *
 * `orientation="vertical"` lays out a left-hand tab list with section headings (via each tab's
 * optional `section` input) beside the active panel - suitable for settings-style UIs.
 *
 * Horizontal bars are equal-width columns while every tab fits; otherwise the tabs keep their label's width and the bar
 * scrolls sideways, with the data tables' chevrons at its ends (`fpc-scroll-chevrons`). The active tab is scrolled into
 * view whenever it changes or the bar is resized.
 *
 * Selection sync runs in `afterRenderEffect` so projected tab `id` inputs are bound before we
 * read them (`contentChildren` can otherwise surface instances too early - NG0950).
 */
@Component({
  selector: 'fpc-tab-group',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fpc-tab-group',
    '[class.fpc-tab-group--vertical]': 'orientation() === "vertical"',
    '[class.fpc-tab-group--horizontal]': 'orientation() === "horizontal"',
    '[class.fpc-tab-group--stretch]': 'stretch()',
  },
  templateUrl: './tab-group.component.html',
  imports: [FpcScrollChevronsComponent],
  styleUrl: './tab-group.component.scss',
})
export class FpcTabGroupComponent {
  readonly activeId = model<string | null>(null);
  readonly ariaLabel = input<string | null>(null);
  readonly orientation = input<'horizontal' | 'vertical'>('horizontal');
  /**
   * Vertical only: the tab list fills its container (width and height) instead of the fixed 14rem rail — for a side
   * nav that lives in a resizable column (e.g. the start pane of `fpc-split-pane`); no own right border.
   */
  readonly stretch = input(false, { transform: booleanAttribute });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly tabs = contentChildren(FpcTabComponent);
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');

  /** Tabs whose `id` binding is available (filters the pre-bind contentChildren window). */
  protected readonly readyTabs = computed(() => this.tabs().filter((tab) => !!tab.id()));

  protected readonly sectionedTabs = computed(() => {
    const groups: Array<{ section: string | null; tabs: FpcTabComponent[] }> = [];

    for (const tab of this.readyTabs()) {
      const section = tab.section() || null;
      const last = groups[groups.length - 1];

      if (last && last.section === section) {
        last.tabs.push(tab);
      } else {
        groups.push({ section, tabs: [tab] });
      }
    }

    return groups;
  });

  constructor() {
    afterRenderEffect(() => {
      const tabs = this.readyTabs();

      if (tabs.length === 0) {
        return;
      }

      const requested = this.activeId();
      const isValid = tabs.some((tab) => tab.id() === requested && !tab.disabled());
      const resolved = isValid ? requested : (tabs.find((tab) => !tab.disabled())?.id() ?? null);

      if (resolved !== requested) {
        this.activeId.set(resolved);
      }

      tabs.forEach((tab) => tab.active.set(tab.id() === resolved));
    });

    let revealed = false;

    afterRenderEffect(() => {
      this.activeId();
      this.readyTabs();
      // The first position is set at once; later changes scroll there.
      untracked(() => this.revealActive(revealed));
      revealed = true;
    });

    const { ownerDocument } = this.host.nativeElement;
    const view = ownerDocument.defaultView as (Window & typeof globalThis) | null;

    if (view?.ResizeObserver) {
      const observer = new view.ResizeObserver(() => this.revealActive(false));

      observer.observe(this.host.nativeElement);
      inject(DestroyRef).onDestroy(() => observer.disconnect());
    }

    // Labels widen once the web fonts are in.
    void ownerDocument.fonts?.ready.then(() => this.revealActive(false));
  }

  /** Scrolls a horizontal bar whose tabs don't fit so that the active tab is fully visible. */
  private revealActive(smooth: boolean): void {
    const bar = this.bar()?.nativeElement;

    if (!bar || this.orientation() !== 'horizontal' || bar.scrollWidth <= bar.clientWidth) return;

    const active = bar.querySelector<HTMLElement>('.fpc-tab-group__item--active');

    if (!active) return;

    const left = fpcScrollRevealTarget(bar, fpcScrollItemExtent(bar, active), FPC_SCROLL_CHEVRON_PX);

    if (left !== bar.scrollLeft) fpcScrollToLeft(bar, left, smooth);
  }

  protected selectTab(tab: FpcTabComponent): void {
    const id = tab.id();

    if (tab.disabled() || !id) {
      return;
    }

    this.activeId.set(id);
    tab.selected.emit(id);
  }

  /** A truncated label (narrow vertical rails) shows the full label as a tooltip, only while it is cut off. */
  protected syncOverflowTitle(event: Event, tab: FpcTabComponent): void {
    const button = event.currentTarget as HTMLElement | null;
    const label = button?.querySelector<HTMLElement>('.fpc-tab-group__label');

    if (!button || !label) {
      return;
    }

    if (label.scrollWidth > label.clientWidth) {
      button.title = tab.label();
    } else {
      button.removeAttribute('title');
    }
  }

  protected onTabAction(tab: FpcTabComponent, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    tab.action.emit();
  }
}
