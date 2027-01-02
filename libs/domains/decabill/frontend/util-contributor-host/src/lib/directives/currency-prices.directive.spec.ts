import { ChangeDetectionStrategy, Component, input, model, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CURRENCY_PRICES } from '../constants/profile-fields.tokens';

import { CurrencyPricesDirective } from './currency-prices.directive';

@Component({
  selector: 'decabill-test-part',
  template:
    '<button type="button" (click)="rows.set(\'CHF\')">{{ targetType() }} {{ idPrefix() }} {{ baseCurrency() }} {{ rows() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly targetType = input<unknown>();
  readonly idPrefix = input<unknown>();
  readonly baseCurrency = input<unknown>();
  readonly rows = model<unknown>();
}

@Component({
  selector: 'decabill-test-page',
  imports: [CurrencyPricesDirective],
  template: `<ng-container
    decabillCurrencyPrices
    [targetType]="'employee_hourly_rate'"
    [idPrefix]="'rate'"
    [baseCurrency]="'EUR'"
    [(rows)]="rows"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly rows = signal<never>('USD' as never);
}

describe('CurrencyPricesDirective', () => {
  it('shows the part of the console and passes changes on', () => {
    TestBed.configureTestingModule({
      imports: [TestPageComponent],
      providers: [{ provide: CURRENCY_PRICES, useValue: TestPartComponent }],
    });

    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    const part = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(part.textContent?.trim()).toBe('employee_hourly_rate rate EUR USD');
    part.click();
    expect(fixture.componentInstance.rows()).toBe('CHF');
  });
});
