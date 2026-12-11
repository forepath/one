import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { currencyOptionLabel, knownCurrencyOptions } from '../currency-options';

import { CurrencySelectComponent } from './currency-select.component';

@Component({
  standalone: true,
  imports: [CurrencySelectComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<framework-currency-select
    [(currency)]="currency"
    [allowEmpty]="allowEmpty()"
    [excludeCodes]="exclude()"
  />`,
})
class HostComponent {
  currency = '';
  readonly allowEmpty = signal(false);
  readonly exclude = signal<string[]>([]);
}

describe('currency options', () => {
  it('labels known codes with their localized name', () => {
    expect(currencyOptionLabel('USD', 'en-US')).toBe('USD US Dollar');
    expect(currencyOptionLabel('eur', 'en-US')).toBe('EUR Euro');
    expect(currencyOptionLabel('XYZ', 'en-US')).toBe('XYZ');
    expect(knownCurrencyOptions('en-US').map((option) => option.code)).toContain('JPY');
    expect(knownCurrencyOptions('en-US').some((option) => option.code === 'XAU')).toBe(false);
  });
});

describe('CurrencySelectComponent', () => {
  function render(setup: (host: HostComponent) => void = () => undefined) {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);

    setup(fixture.componentInstance);
    fixture.detectChanges();
    fixture.detectChanges();

    const select = fixture.debugElement.children[0].componentInstance as CurrencySelectComponent;

    return { fixture, host: fixture.componentInstance, select };
  }

  it('defaults an empty value to EUR where a currency is required', () => {
    const { host, select } = render();

    expect(host.currency).toBe('EUR');
    expect(select.displayText()).toBe('EUR Euro');
  });

  it('keeps an empty filter value and clears the chosen currency', () => {
    const { host, select, fixture } = render((h) => {
      h.allowEmpty.set(true);
      h.currency = 'usd';
    });

    expect(host.currency).toBe('USD');

    select.clear();
    fixture.detectChanges();
    expect(host.currency).toBe('');
  });

  it('searches by code or name and leaves excluded codes out', () => {
    const { host, select, fixture } = render((h) => h.exclude.set(['EUR']));

    expect(host.currency).toBe('');

    select.onQuery('dollar');
    expect(select.matches().map((option) => option.code)).toEqual(expect.arrayContaining(['USD', 'CAD', 'AUD']));

    select.onQuery('eur');
    expect(select.matches().some((option) => option.code === 'EUR')).toBe(false);

    select.pick('CHF', new Event('mousedown'));
    fixture.detectChanges();
    expect(host.currency).toBe('CHF');
    expect(select.displayText()).toBe('CHF Swiss Franc');
  });

  it('shows a stored unknown code as it is', () => {
    const { host, select } = render((h) => (h.currency = 'XYZ'));

    expect(host.currency).toBe('XYZ');
    expect(select.displayText()).toBe('XYZ');
  });
});
