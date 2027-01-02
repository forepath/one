import { TestBed } from '@angular/core/testing';

import { ExchangeRatesFacade } from '../../state/exchange-rates/exchange-rates.facade';
import { createTestOverview, createTestRatesFacade, mockWindowWidth } from '../../testing/exchange-rates.testing';

import { ExchangeRateSummaryComponent } from './exchange-rate-summary.component';

describe('ExchangeRateSummaryComponent', () => {
  beforeAll(mockWindowWidth);

  const create = () => {
    const facade = createTestRatesFacade();

    TestBed.configureTestingModule({ providers: [{ provide: ExchangeRatesFacade, useValue: facade }] });
    const fixture = TestBed.createComponent(ExchangeRateSummaryComponent);

    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    return { facade, fixture, element, find: (id: string) => element.querySelector(`[data-testid="${id}"]`) };
  };

  it('knows nothing before the overview is loaded', () => {
    const { element, find } = create();

    expect(element.textContent).toContain('-');
    expect(find('exchange-rates-missing')).toBeNull();
    expect(find('exchange-rates-currencies')).toBeNull();
  });

  it('shows the currencies in use and warns about missing rates', () => {
    const { facade, fixture, find } = create();

    facade.overview.set(createTestOverview());
    fixture.detectChanges();
    expect(find('exchange-rates-summary')?.textContent).toMatch(/EUR[^]*2[^]*1[^]*2026/);
    expect(find('exchange-rates-currencies')?.textContent).toMatch(/USD[^]*ARS/);
    expect(find('exchange-rates-missing')?.textContent).toContain('(at most 14 days old) for ARS.');

    facade.overview.set(createTestOverview({ missingCurrencies: [] }));
    fixture.detectChanges();
    expect(find('exchange-rates-missing')).toBeNull();
  });

  it('says why the overview could not be loaded', () => {
    const { facade, fixture, element } = create();

    facade.overviewError.set('Down');
    fixture.detectChanges();
    expect(element.textContent).toContain('Down');
  });
});
