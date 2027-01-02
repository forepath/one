import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { FxUnconvertedAmount } from '../types/currency.types';

import { FxNoticeComponent } from './fx-notice.component';

@Component({
  standalone: true,
  imports: [FxNoticeComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<decabill-fx-notice
    [unconverted]="unconverted()"
    [pendingDocuments]="pending()"
    [pendingCurrencies]="currencies()"
  />`,
})
class HostComponent {
  readonly unconverted = signal<FxUnconvertedAmount[]>([]);
  readonly pending = signal(0);
  readonly currencies = signal<string[]>([]);
}

describe('FxNoticeComponent', () => {
  function render() {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();

    return { fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('renders nothing when the figures are complete', () => {
    const { el, fixture, host } = render();

    expect(el.querySelector('[data-testid="fx-notice"]')).toBeNull();

    host.unconverted.set([{ currency: 'USD', amount: 0 }]);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="fx-notice"]')).toBeNull();
  });

  it('lists every amount left out in its own currency', () => {
    const { el, fixture, host } = render();

    host.unconverted.set([
      { currency: 'USD', amount: 1200 },
      { currency: 'GBP', amount: -15.5 },
    ]);
    fixture.detectChanges();

    const badges = [...el.querySelectorAll('[data-testid="fx-notice-amount"]')].map((b) => b.textContent?.trim());

    expect(badges).toHaveLength(2);
    expect(badges[0]).toContain('1,200.00');
    expect(badges[0]).toMatch(/\$|USD/);
    expect(badges[1]).toMatch(/£|GBP/);
  });

  it('shows the documents waiting for a rate with their currencies', () => {
    const { el, fixture, host } = render();

    host.pending.set(3);
    host.currencies.set(['ARS', 'KES']);
    fixture.detectChanges();

    expect(el.textContent).toContain('3 foreign-currency documents');
    expect(
      [...el.querySelectorAll('[data-testid="fx-notice-pending-currency"]')].map((b) => b.textContent?.trim()),
    ).toEqual(['ARS', 'KES']);
  });
});
