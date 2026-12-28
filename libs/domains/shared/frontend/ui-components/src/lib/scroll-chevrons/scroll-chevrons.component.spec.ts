import { ChangeDetectionStrategy, Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcScrollChevronsComponent, provideFpcScrollChevronsLabels } from './scroll-chevrons.component';

@Component({
  standalone: true,
  imports: [FpcScrollChevronsComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div #row class="fpc-scroll-row">
      @for (item of [0, 1, 2, 3]; track item) {
        <a class="item">{{ item }}</a>
      }
    </div>
    <fpc-scroll-chevrons [target]="row" itemSelector=".item" />
  `,
})
class HostComponent {}

describe('FpcScrollChevronsComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let row: HTMLElement;
  const button = (side: 'previous' | 'next') =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="fpc-scroll-${side}"]`) as HTMLButtonElement;
  const shown = () =>
    (['previous', 'next'] as const).map((side) =>
      button(side).classList.contains('fpc-scroll-chevrons__button--shown'),
    );

  function layout(clientWidth: number, scrollLeft = 0): void {
    Object.defineProperties(row, {
      clientWidth: { value: clientWidth, configurable: true },
      scrollWidth: { value: 400, configurable: true },
    });
    row.scrollLeft = scrollLeft;
    // Four items of 100 px each, moved by the scroll position.
    row.querySelectorAll<HTMLElement>('.item').forEach((item, index) => {
      item.getBoundingClientRect = () =>
        ({ left: index * 100 - row.scrollLeft, right: (index + 1) * 100 - row.scrollLeft }) as DOMRect;
    });
    row.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideFpcScrollChevronsLabels({ next: 'Nach rechts scrollen' })],
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    row = (fixture.nativeElement as HTMLElement).querySelector('.fpc-scroll-row') as HTMLElement;
    row.scrollTo = jest.fn();
  });

  it('shows no chevron while everything fits', () => {
    layout(400);

    expect(shown()).toEqual([false, false]);
  });

  it('shows a chevron only on the sides with more items', () => {
    layout(200);
    expect(shown()).toEqual([false, true]);

    layout(200, 100);
    expect(shown()).toEqual([true, true]);

    layout(200, 200);
    expect(shown()).toEqual([true, false]);
  });

  it('reveals the next cut-off item clear of the chevron, clamped to the ends', () => {
    layout(200);
    button('next').click();
    // The second item ends under the chevron, so it is the next one: its end moves to 32 px before the edge.
    expect(row.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 32 }));

    layout(200, 100);
    button('previous').click();
    expect(row.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 68 }));

    layout(200, 20);
    button('previous').click();
    expect(row.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0 }));
  });

  it('stays out of the tab order and takes the app-wide labels', () => {
    expect(button('next').tabIndex).toBe(-1);
    expect(button('next').getAttribute('aria-hidden')).toBe('true');
    expect([button('previous').title, button('next').title]).toEqual(['Scroll left', 'Nach rechts scrollen']);
  });
});
