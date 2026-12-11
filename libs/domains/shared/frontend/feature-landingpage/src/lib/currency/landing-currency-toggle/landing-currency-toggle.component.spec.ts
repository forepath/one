import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { FpcLanguageSwitcherComponent } from '@forepath/shared/frontend/ui-components';
import { ENVIRONMENT } from '@forepath/shared/frontend/util-configuration';

import { LANDING_CURRENCY_STORAGE_KEY, LandingCurrencyService } from '../landing-currency.service';

import { LandingCurrencyToggleComponent } from './landing-currency-toggle.component';

describe('LandingCurrencyToggleComponent', () => {
  const apiUrl = 'http://api.test/api';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ENVIRONMENT, useValue: { landing: { urls: { portal: '', restApi: apiUrl } } } },
      ],
    });
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.inject(HttpTestingController).verify();
  });

  async function render() {
    const fixture = TestBed.createComponent(LandingCurrencyToggleComponent);

    fixture.detectChanges();
    await fixture.whenStable();

    TestBed.inject(HttpTestingController)
      .expectOne(`${apiUrl}/public/exchange-rates`)
      .flush({
        base: 'EUR',
        defaultCurrency: 'EUR',
        rates: [
          { currency: 'EUR', rate: 1, rateDate: '2026-12-03' },
          { currency: 'USD', rate: 1.08, rateDate: '2026-12-03' },
          { currency: 'CHF', rate: 0.94, rateDate: '2026-12-03' },
        ],
      });
    fixture.detectChanges();

    const switcher = fixture.debugElement.query(By.directive(FpcLanguageSwitcherComponent))
      .componentInstance as FpcLanguageSwitcherComponent;

    return { fixture, switcher };
  }

  it('renders the footer chip with the active code and loads the rates after rendering', async () => {
    const { fixture, switcher } = await render();
    const trigger = fixture.nativeElement.querySelector('.fpc-language-switcher__trigger button') as HTMLElement;

    expect(fixture.nativeElement.querySelector('.fpc-language-switcher--footer')).not.toBeNull();
    expect(trigger.textContent?.trim()).toBe('EUR');
    expect(trigger.getAttribute('aria-label')).toBe('Currency: EUR');
    expect(trigger.getAttribute('title')).toBe('Currency');
    expect(trigger.querySelector('.bi-currency-exchange')).not.toBeNull();
    expect(switcher.locales()).toEqual([
      { code: 'EUR', label: 'Euro (EUR)' },
      { code: 'CHF', label: 'Swiss Franc (CHF)' },
      { code: 'USD', label: 'US Dollar (USD)' },
    ]);
    expect(switcher.locale()).toBe('EUR');
  });

  it('stores the choice', async () => {
    const { fixture, switcher } = await render();

    switcher.locale.set('USD');
    fixture.detectChanges();

    expect(TestBed.inject(LandingCurrencyService).currency()).toBe('USD');
    expect(localStorage.getItem(LANDING_CURRENCY_STORAGE_KEY)).toBe('USD');
    expect(fixture.nativeElement.querySelector('.fpc-language-switcher__label').textContent.trim()).toBe('USD');
  });
});
