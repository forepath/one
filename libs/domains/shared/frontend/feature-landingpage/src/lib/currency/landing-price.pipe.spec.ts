import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/shared/frontend/util-configuration';

import { LandingCurrencyService } from './landing-currency.service';
import { LANDING_PRICE_EN, formatLandingPrice } from './landing-price';
import { LandingPricePipe } from './landing-price.pipe';

@Component({
  selector: 'shared-landing-price-host',
  standalone: true,
  imports: [LandingPricePipe],
  template: `<span class="a">{{ 499 | landingPrice: 0 }}/mo</span
    ><span class="c">{{ 2000000 | landingPrice: { decimals: 0 } }}</span
    ><span class="b">{{ 30.54 | landingPrice }}</span>`,
})
class HostComponent {}

describe('LandingPricePipe', () => {
  const apiUrl = 'http://api.test/api';
  const nbsp = ' ';

  function setup(locale = 'en') {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LOCALE_ID, useValue: locale },
        { provide: ENVIRONMENT, useValue: { landing: { urls: { portal: '', restApi: apiUrl } } } },
      ],
    });

    const fixture = TestBed.createComponent(HostComponent);
    const service = TestBed.inject(LandingCurrencyService);

    fixture.detectChanges();

    const text = (selector: string) => (fixture.nativeElement.querySelector(selector) as HTMLElement).textContent;
    const loadRates = () => {
      service.loadRates();
      TestBed.inject(HttpTestingController)
        .expectOne(`${apiUrl}/public/exchange-rates`)
        .flush({
          base: 'EUR',
          defaultCurrency: 'EUR',
          rates: [
            { currency: 'EUR', rate: 1, rateDate: '2026-12-03' },
            { currency: 'USD', rate: 1.0842, rateDate: '2026-12-03' },
            { currency: 'JPY', rate: 162.37, rateDate: '2026-12-03' },
          ],
        });
      fixture.detectChanges();
    };

    return { fixture, service, text, loadRates };
  }

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('renders the former EUR text by default', () => {
    const { text, loadRates } = setup();

    expect(text('.a')).toBe('€499/mo');
    expect(text('.b')).toBe('€30.54');
    expect(text('.c')).toBe('€2,000,000');

    loadRates();
    expect(text('.a')).toBe('€499/mo');
    expect(text('.b')).toBe('€30.54');
  });

  it('formats EUR the German way in the German locale', () => {
    const { text } = setup('de');

    expect(text('.a')).toBe(`499${nbsp}€/mo`);
    expect(text('.b')).toBe(`30,54${nbsp}€`);
  });

  it('converts into the chosen currency once the rates are there', () => {
    const { text, service, fixture, loadRates } = setup();

    service.select('USD');
    fixture.detectChanges();
    // No rate yet: the EUR amount, never an invented figure.
    expect(text('.b')).toBe('€30.54');

    loadRates();
    expect(text('.a')).toBe('$541/mo');
    expect(text('.b')).toBe('$33.11');

    service.select('JPY');
    fixture.detectChanges();
    expect(text('.a')).toBe('¥81,023/mo');
    expect(text('.b')).toBe('¥4,959');
  });

  it('formats converted amounts in the German locale', () => {
    const { text, service, fixture, loadRates } = setup('de');

    loadRates();
    service.select('USD');
    fixture.detectChanges();

    expect(text('.b')).toBe(`33,11${nbsp}$`);
  });

  it('keeps the en format for untranslated copy on a German page', () => {
    const { service } = setup('de');
    const pipe = TestBed.runInInjectionContext(() => new LandingPricePipe());

    expect(pipe.transform(1160.62, LANDING_PRICE_EN)).toBe('€1,160.62');
    expect(pipe.transform(512, { ...LANDING_PRICE_EN, decimals: 0 })).toBe('€512');
    expect(service.format(30.54)).toBe(`30,54${nbsp}€`);
  });

  it('renders nothing for a missing amount', () => {
    setup();

    expect(TestBed.runInInjectionContext(() => new LandingPricePipe()).transform(null)).toBe('');
  });

  it('formatLandingPrice never shows more digits than the currency has', () => {
    expect(formatLandingPrice(1234.5, 'JPY', 'en', { decimals: 2 })).toBe('¥1,235');
    expect(formatLandingPrice(2000000, 'EUR', 'en', { decimals: 0 })).toBe('€2,000,000');
    expect(formatLandingPrice(1160.62, 'EUR', 'en')).toBe('€1,160.62');
  });
});
