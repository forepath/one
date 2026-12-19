import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import {
  AdminCatalogPricesService,
  type CatalogPricePreview,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import {
  CatalogCurrencyPricesComponent,
  MeterOverridePriceRows,
  catalogPriceRows,
  catalogPricesPayload,
  type CatalogPriceRow,
} from './catalog-currency-prices.component';

@Component({
  standalone: true,
  imports: [CatalogCurrencyPricesComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<framework-catalog-currency-prices
    [targetType]="targetType()"
    [eurAmount]="eurAmount()"
    [baseCurrency]="baseCurrency()"
    [(rows)]="rows"
  />`,
})
class HostComponent {
  rows: CatalogPriceRow[] = [];
  readonly eurAmount = signal<number | string | null>(10);
  readonly baseCurrency = signal('EUR');
  readonly targetType = signal<'service_plan' | 'meter'>('service_plan');
}

describe('catalog price helpers', () => {
  it('turns stored prices into rows and rows into a payload (EUR, empty, duplicate and invalid rows dropped)', () => {
    expect(catalogPriceRows([{ currency: 'USD', amount: 12.5 }])).toEqual([{ currency: 'USD', amount: '12.5' }]);
    expect(catalogPriceRows(undefined)).toEqual([]);
    expect(
      catalogPricesPayload([
        { currency: 'usd', amount: '12.5' },
        { currency: 'GBP', amount: '' },
        { currency: '', amount: '3' },
        { currency: 'EUR', amount: '9' },
        { currency: 'USD', amount: '13' },
        { currency: 'CHF', amount: '4,20' },
        { currency: 'JPY', amount: 'abc' },
      ]),
    ).toEqual([
      { currency: 'USD', amount: 12.5 },
      { currency: 'CHF', amount: 4.2 },
    ]);
  });

  it('excludes the given base currency instead of EUR (EUR is kept when the base is another currency)', () => {
    const rows: CatalogPriceRow[] = [
      { currency: 'USD', amount: '12' },
      { currency: 'EUR', amount: '10' },
      { currency: 'CHF', amount: '9' },
    ];

    expect(catalogPricesPayload(rows, 'EUR')).toEqual(catalogPricesPayload(rows));
    expect(catalogPricesPayload(rows, 'usd')).toEqual([
      { currency: 'EUR', amount: 10 },
      { currency: 'CHF', amount: 9 },
    ]);
  });

  it('keeps one stable row list per modal and meter and only sends override prices with an own unit price', () => {
    const rows = new MeterOverridePriceRows();
    const meter = { meterId: 'm-1', prices: [{ currency: 'USD', amount: 0.02 }] };
    const first = rows.get('edit', meter);

    expect(rows.get('edit', meter)).toBe(first);
    expect(first).toEqual([{ currency: 'USD', amount: '0.02' }]);
    expect(rows.payload('create', 'm-1', true)).toBeUndefined();
    expect(rows.payload('edit', 'm-1', false)).toBeUndefined();

    rows.set('edit', 'm-1', [{ currency: 'GBP', amount: '0.015' }]);
    expect(rows.payload('edit', 'm-1', true)).toEqual([{ currency: 'GBP', amount: 0.015 }]);

    rows.reset('edit');
    expect(rows.get('edit', meter)).toEqual([{ currency: 'USD', amount: '0.02' }]);
  });
});

describe('CatalogCurrencyPricesComponent', () => {
  let preview: jest.Mock;

  function render(setup: (host: HostComponent) => void = () => undefined) {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [{ provide: AdminCatalogPricesService, useValue: { preview } }],
    });
    const fixture = TestBed.createComponent(HostComponent);

    setup(fixture.componentInstance);
    fixture.detectChanges();

    const editor = fixture.debugElement.children[0].componentInstance as CatalogCurrencyPricesComponent;

    return { fixture, host: fixture.componentInstance, editor, el: fixture.nativeElement as HTMLElement };
  }

  const answer = (items: CatalogPricePreview['items']) => of({ eurAmount: 10, items });

  beforeEach(() => {
    preview = jest.fn(() => answer([]));
  });

  it('shows derived prices of the currencies in use and a derived hint for rows without an amount', fakeAsync(() => {
    preview.mockReturnValue(
      answer([
        { currency: 'GBP', amount: 8.5, source: 'derived', rate: 0.85, rateDate: '2026-12-02' },
        { currency: 'JPY', amount: null, source: null },
        { currency: 'USD', amount: 10.5, source: 'derived', rate: 1.05, rateDate: '2026-12-02' },
      ]),
    );

    const { fixture, el, editor } = render((host) => {
      host.rows = [{ currency: 'USD', amount: '' }];
    });

    tick(300);
    fixture.detectChanges();

    expect(preview).toHaveBeenCalledWith({ targetType: 'service_plan', eurAmount: 10, currencies: ['USD'] });

    const badges = [...el.querySelectorAll('[data-testid="catalog-currency-price-badge"]')].map((b) =>
      b.textContent?.trim(),
    );

    expect(badges).toHaveLength(2);
    expect(badges[0]).toContain('8.50');
    expect(badges[1]).toBe('JPY no exchange rate');
    expect(el.querySelector('[data-testid="catalog-currency-price-derived"]')?.textContent).toContain('10.50');
    expect(editor.derivedPlaceholder('USD')).toBe('10.5');
  }));

  it('hides the hint once an explicit amount is entered and excludes EUR and the other rows from the picker', fakeAsync(() => {
    preview.mockReturnValue(answer([{ currency: 'USD', amount: 10.5, source: 'derived' }]));

    const { fixture, el, editor, host } = render((h) => {
      h.rows = [
        { currency: 'USD', amount: '' },
        { currency: 'GBP', amount: '9' },
      ];
    });

    tick(300);
    fixture.detectChanges();
    editor.setAmount(0, '11');
    fixture.detectChanges();

    expect(host.rows[0]).toEqual({ currency: 'USD', amount: '11' });
    expect(el.querySelector('[data-testid="catalog-currency-price-derived"]')).toBeNull();
    expect(editor.excludedFor(0)).toEqual(['EUR', 'GBP']);
    expect(editor.excludedFor(1)).toEqual(['EUR', 'USD']);
  }));

  it('asks for nothing without an EUR price and survives preview errors', fakeAsync(() => {
    const { fixture, host, el } = render((h) => h.eurAmount.set(''));

    tick(300);
    expect(preview).not.toHaveBeenCalled();

    preview.mockReturnValue(throwError(() => new Error('down')));
    host.eurAmount.set('5');
    fixture.detectChanges();
    tick(300);
    fixture.detectChanges();

    expect(preview).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-testid="catalog-currency-prices-derived-list"]')).toBeNull();
  }));

  it('skips the EUR preview and derived hints for a base other than EUR and excludes that base', fakeAsync(() => {
    preview.mockReturnValue(answer([{ currency: 'GBP', amount: 8.5, source: 'derived' }]));

    const { fixture, el, editor } = render((h) => {
      h.baseCurrency.set('USD');
      h.rows = [
        { currency: 'EUR', amount: '' },
        { currency: 'GBP', amount: '9' },
      ];
    });

    tick(300);
    fixture.detectChanges();

    expect(preview).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="catalog-currency-prices-derived-list"]')).toBeNull();
    expect(el.querySelector('[data-testid="catalog-currency-price-derived"]')).toBeNull();
    expect(editor.excludedFor(0)).toEqual(['USD', 'GBP']);
    expect(editor.emptyText()).toBe('No prices in other currencies yet.');
  }));

  it('formats small unit prices with more decimals for meters', fakeAsync(() => {
    preview.mockReturnValue(answer([{ currency: 'USD', amount: 0.004, source: 'derived' }]));

    const { fixture, el } = render((h) => {
      h.targetType.set('meter');
      h.eurAmount.set(0.01);
    });

    tick(300);
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="catalog-currency-price-badge"]')?.textContent).toContain('0.004');
  }));
});
