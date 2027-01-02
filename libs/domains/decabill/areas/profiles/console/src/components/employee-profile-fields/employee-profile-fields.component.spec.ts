import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { COUNTRIES, CURRENCY_PRICES } from '@forepath/decabill/frontend/util-contributor-host';

import { emptyRateForm } from '../../utils/employee-rate.utils';

import { EmployeeProfileFieldsComponent } from './employee-profile-fields.component';

@Component({ selector: 'decabill-test-part', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class TestPartComponent {
  readonly targetType = input<unknown>();
  readonly idPrefix = input<unknown>();
  readonly baseCurrency = input<unknown>();
  readonly rows = model<unknown>();
}

describe('EmployeeProfileFieldsComponent', () => {
  let fixture: ComponentFixture<EmployeeProfileFieldsComponent>;
  const find = <T extends Element>(selector: string): T | null =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: COUNTRIES, useValue: [{ code: 'DE', name: 'Germany' }] },
        { provide: CURRENCY_PRICES, useValue: TestPartComponent },
      ],
    });
    fixture = TestBed.createComponent(EmployeeProfileFieldsComponent);
    fixture.componentRef.setInput('form', { lastName: '' });
    fixture.componentRef.setInput('rate', { ...emptyRateForm(), amount: '42', currency: 'CHF' });
    fixture.componentRef.setInput('prefix', 'create');
    fixture.detectChanges();
  });

  it('writes what is typed into the form of the page', async () => {
    await fixture.whenStable();

    const field = find<HTMLInputElement>('#createEmployeeLastName');

    field!.value = 'Lovelace';
    field!.dispatchEvent(new Event('input'));

    expect(fixture.componentInstance.form().lastName).toBe('Lovelace');
  });

  it('shows the currency next to the rate', () => {
    expect(find('[data-testid="employee-rate-card"]')?.textContent).toContain('CHF');
  });
});
