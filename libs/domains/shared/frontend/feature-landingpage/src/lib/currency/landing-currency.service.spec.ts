import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/shared/frontend/util-configuration';

import {
  LANDING_CURRENCY_STORAGE_KEY,
  LandingCurrencyService,
  parseLandingCurrency,
  roundToMinorUnits,
} from './landing-currency.service';

describe('LandingCurrencyService', () => {
  const apiUrl = 'http://api.test/api';
  const ratesUrl = `${apiUrl}/public/exchange-rates`;
  const rates = {
    base: 'EUR',
    defaultCurrency: 'EUR',
    rates: [
      { currency: 'EUR', rate: 1, rateDate: '2026-12-03' },
      { currency: 'USD', rate: 1.0842, rateDate: '2026-12-03' },
      { currency: 'JPY', rate: 162.37, rateDate: '2026-12-03' },
      { currency: 'KWD', rate: 0.33317, rateDate: '2026-12-03' },
    ],
  };

  function withUrl(search: string): void {
    window.history.replaceState({}, '', `/pricing${search}`);
  }

  function setup(platform: 'browser' | 'server' = 'browser', locale = 'en'): LandingCurrencyService {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PLATFORM_ID, useValue: platform },
        { provide: LOCALE_ID, useValue: locale },
        { provide: ENVIRONMENT, useValue: { landing: { urls: { portal: '', restApi: apiUrl } } } },
      ],
    });

    return TestBed.inject(LandingCurrencyService);
  }

  function loadRates(service: LandingCurrencyService, body: object = rates): void {
    service.loadRates();
    TestBed.inject(HttpTestingController).expectOne(ratesUrl).flush(body);
  }

  afterEach(() => {
    localStorage.clear();
    withUrl('');
    TestBed.resetTestingModule();
  });

  it('starts in EUR without a choice', () => {
    const service = setup();

    expect(service.selected()).toBeNull();
    expect(service.currency()).toBe('EUR');
    expect(service.options()).toEqual(['EUR']);
  });

  it('restores the stored choice', () => {
    localStorage.setItem(LANDING_CURRENCY_STORAGE_KEY, 'USD');

    expect(setup().currency()).toBe('USD');
  });

  it('lets a valid URL currency win and remembers it', () => {
    localStorage.setItem(LANDING_CURRENCY_STORAGE_KEY, 'USD');
    withUrl('?currency=chf');

    expect(setup().selected()).toBe('CHF');
    expect(localStorage.getItem(LANDING_CURRENCY_STORAGE_KEY)).toBe('CHF');
  });

  it('ignores unknown codes from the URL and the storage', () => {
    localStorage.setItem(LANDING_CURRENCY_STORAGE_KEY, 'XYZ');
    withUrl('?currency=ABC');

    expect(setup().selected()).toBeNull();
  });

  it.each(['decabill-landing-currency', 'agenstra-landing-currency'])('migrates the former key %s', (key) => {
    localStorage.setItem(key, 'gbp');

    expect(setup().selected()).toBe('GBP');
    expect(localStorage.getItem(LANDING_CURRENCY_STORAGE_KEY)).toBe('GBP');
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('prefers the shared key over a former one', () => {
    localStorage.setItem(LANDING_CURRENCY_STORAGE_KEY, 'USD');
    localStorage.setItem('decabill-landing-currency', 'GBP');

    expect(setup().selected()).toBe('USD');
  });

  it('persists a new choice and clears it again', () => {
    const service = setup();

    service.select('gbp');
    expect(service.selected()).toBe('GBP');
    expect(localStorage.getItem(LANDING_CURRENCY_STORAGE_KEY)).toBe('GBP');

    service.select(null);
    expect(service.selected()).toBeNull();
    expect(localStorage.getItem(LANDING_CURRENCY_STORAGE_KEY)).toBeNull();
  });

  it('never has a choice and loads no rates on the server', () => {
    localStorage.setItem(LANDING_CURRENCY_STORAGE_KEY, 'USD');
    withUrl('?currency=USD');
    const service = setup('server');

    service.loadRates();

    expect(service.selected()).toBeNull();
    expect(service.currency()).toBe('EUR');
    TestBed.inject(HttpTestingController).expectNone(ratesUrl);
  });

  it('offers EUR first and every currency with a rate, once', () => {
    const service = setup();

    loadRates(service);
    service.loadRates();

    TestBed.inject(HttpTestingController).expectNone(ratesUrl);
    expect(service.options()).toEqual(['EUR', 'JPY', 'KWD', 'USD']);
  });

  it('uses the default currency of the API without a choice', () => {
    const service = setup();

    loadRates(service, { ...rates, defaultCurrency: 'USD' });

    expect(service.currency()).toBe('USD');
    expect(service.convert(100)).toBe(108.42);
  });

  it('converts into the active currency, rounded to its minor units', () => {
    const service = setup();

    loadRates(service);

    expect(service.convert(499)).toBe(499);

    service.select('USD');
    expect(service.convert(30.54)).toBe(33.11);

    service.select('JPY');
    expect(service.convert(30.54)).toBe(4959);

    service.select('KWD');
    expect(service.convert(30.54)).toBe(10.175);
  });

  it('has no conversion without a rate and formats the EUR amount instead', () => {
    const service = setup();

    loadRates(service);
    service.select('GBP');

    expect(service.convert(499)).toBeNull();
    expect(service.format(499, { decimals: 0 })).toBe('€499');
    expect(service.options()).toContain('GBP');
  });

  it('keeps EUR when the rates cannot be loaded', () => {
    const service = setup();

    service.loadRates();
    TestBed.inject(HttpTestingController).expectOne(ratesUrl).error(new ProgressEvent('error'));
    service.select('USD');

    expect(service.convert(10)).toBeNull();
    expect(service.format(10)).toBe('€10.00');
  });

  it('parseLandingCurrency accepts known codes only', () => {
    expect(parseLandingCurrency(' usd ')).toBe('USD');
    expect(parseLandingCurrency('XYZ')).toBeNull();
    expect(parseLandingCurrency(undefined)).toBeNull();
  });

  it('roundToMinorUnits follows the currency', () => {
    expect(roundToMinorUnits(1.005, 'EUR')).toBe(1.01);
    expect(roundToMinorUnits(1234.5, 'JPY')).toBe(1235);
    expect(roundToMinorUnits(1.2346, 'KWD')).toBe(1.235);
  });
});
