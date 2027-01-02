import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { CONSOLE_CAPABILITIES, COUNTRIES } from '@forepath/decabill/frontend/util-contributor-host';

import { SupplierProfileFieldsComponent } from './supplier-profile-fields.component';

describe('SupplierProfileFieldsComponent', () => {
  const isAccountingEnabled = signal(true);
  let fixture: ComponentFixture<SupplierProfileFieldsComponent>;
  const find = <T extends Element>(selector: string): T | null =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: COUNTRIES, useValue: [{ code: 'DE', name: 'Germany' }] },
        { provide: CONSOLE_CAPABILITIES, useValue: { isAccountingEnabled } },
      ],
    });
    fixture = TestBed.createComponent(SupplierProfileFieldsComponent);
    fixture.componentRef.setInput('form', { lastName: '', vatIdValidationStatus: 'valid' });
    fixture.componentRef.setInput('prefix', 'edit');
    fixture.detectChanges();
  });

  it('writes what is typed into the form of the page', async () => {
    await fixture.whenStable();

    const field = find<HTMLInputElement>('#editLastName');

    field!.value = 'Lovelace';
    field!.dispatchEvent(new Event('input'));

    expect(fixture.componentInstance.form().lastName).toBe('Lovelace');
  });

  it('asks for an account only with accounting', () => {
    expect(find('#editDefaultExpenseAccount')).not.toBeNull();
    isAccountingEnabled.set(false);
    fixture.detectChanges();
    expect(find('#editDefaultExpenseAccount')).toBeNull();
  });
});
