import { Component, signal, ChangeDetectionStrategy } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FpcTabComponent } from '../tab/tab.component';

import { FpcTabGroupComponent } from './tab-group.component';

@Component({
  standalone: true,
  imports: [FpcTabGroupComponent, FpcTabComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-tab-group activeId="a">
      <fpc-tab id="a" label="Summary" />
      <fpc-tab id="b" label="Task history" />
    </fpc-tab-group>
  `,
})
class HostComponent {}

function setWidths(label: HTMLElement, scrollWidth: number, clientWidth: number): void {
  Object.defineProperty(label, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(label, 'clientWidth', { configurable: true, value: clientWidth });
}

describe('FpcTabGroupComponent', () => {
  it('shows the full label as a tooltip only while the equal-width tab cuts it off', () => {
    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button[role="tab"]');
    const [summary, history] = Array.from(buttons);

    setWidths(summary.querySelector('.fpc-tab-group__label') as HTMLElement, 60, 60);
    setWidths(history.querySelector('.fpc-tab-group__label') as HTMLElement, 92, 54);

    summary.dispatchEvent(new Event('mouseenter'));
    history.dispatchEvent(new Event('focus'));
    expect(summary.hasAttribute('title')).toBe(false);
    expect(history.title).toBe('Task history');

    // Wide enough again (resize): the tooltip goes away on the next hover.
    setWidths(history.querySelector('.fpc-tab-group__label') as HTMLElement, 92, 120);
    history.dispatchEvent(new Event('mouseenter'));
    expect(history.hasAttribute('title')).toBe(false);
  });
});

@Component({
  standalone: true,
  imports: [FpcTabGroupComponent, FpcTabComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-tab-group [(activeId)]="active" [orientation]="orientation()">
      @for (id of ids; track id) {
        <fpc-tab [id]="id" [label]="'Tab ' + id" />
      }
    </fpc-tab-group>
  `,
})
class OverflowHostComponent {
  readonly ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  readonly active = signal<string | null>('a');
  readonly orientation = signal<'horizontal' | 'vertical'>('horizontal');
}

describe('FpcTabGroupComponent horizontal overflow', () => {
  function render(width: number, orientation: 'horizontal' | 'vertical' = 'horizontal') {
    const fixture = TestBed.createComponent(OverflowHostComponent);

    fixture.componentInstance.orientation.set(orientation);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const bar = root.querySelector('.fpc-tab-group__bar') as HTMLElement;

    // jsdom has no layout: every tab is 100 px wide, the bar `width`.
    Object.defineProperties(bar, { clientWidth: { value: width }, scrollWidth: { value: Math.max(width, 600) } });
    bar.querySelectorAll<HTMLElement>('.fpc-tab-group__item').forEach((item, index) => {
      item.getBoundingClientRect = () =>
        ({ left: index * 100 - bar.scrollLeft, right: (index + 1) * 100 - bar.scrollLeft }) as DOMRect;
    });
    bar.scrollTo = jest.fn();

    return { fixture, root, bar };
  }

  it('keeps every tab in the bar, with the scroll chevrons next to it', () => {
    const { root } = render(400);

    expect(root.querySelectorAll('[role="tablist"] [role="tab"]')).toHaveLength(6);
    expect(root.querySelector('.fpc-tab-group__frame > fpc-scroll-chevrons')).not.toBeNull();
  });

  it('scrolls a newly active tab into view, clear of the chevrons', () => {
    const { fixture, bar } = render(400);

    fixture.componentInstance.active.set('d');
    fixture.detectChanges();
    // The fourth tab ends at 400 px: 32 px more for the chevron.
    expect(bar.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 32 }));

    fixture.componentInstance.active.set('f');
    fixture.detectChanges();
    expect(bar.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 200 }));
  });

  it('does not scroll while the active tab is visible or everything fits', () => {
    for (const width of [400, 800]) {
      const { fixture, bar } = render(width);

      fixture.componentInstance.active.set('b');
      fixture.detectChanges();
      expect(bar.scrollTo).not.toHaveBeenCalled();
    }
  });

  it('has no chevrons beside a vertical list', () => {
    expect(render(400, 'vertical').root.querySelector('fpc-scroll-chevrons')).toBeNull();
  });
});
