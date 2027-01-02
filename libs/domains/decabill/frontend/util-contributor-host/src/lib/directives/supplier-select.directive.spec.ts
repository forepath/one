import { ChangeDetectionStrategy, Component, input, model, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SUPPLIER_SELECT } from '../constants/profile-fields.tokens';

import { SupplierSelectDirective } from './supplier-select.directive';

const reset = jest.fn();

@Component({
  selector: 'decabill-test-select',
  template:
    '<button [id]="inputId()" (click)="selectedSupplierId.set(\'b\')">{{ selectedSupplierId() }} {{ required() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestSelectComponent {
  readonly inputId = input('');
  readonly required = input(false);
  readonly disabled = input(false);
  readonly suppliers = input<readonly unknown[]>([]);
  readonly selectedSupplierId = model('');
  readonly reset = reset;
}

@Component({
  selector: 'decabill-test-form',
  imports: [SupplierSelectDirective],
  template:
    '<ng-container #field="decabillSupplierSelect" decabillSupplierSelect inputId="field" [required]="true" [(selectedSupplierId)]="choice" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestFormComponent {
  readonly choice = signal('a');
  readonly field = viewChild.required<SupplierSelectDirective>('field');
}

describe('SupplierSelectDirective', () => {
  it('passes the choice on and clears the search of the field', () => {
    TestBed.configureTestingModule({
      imports: [TestFormComponent],
      providers: [{ provide: SUPPLIER_SELECT, useValue: TestSelectComponent }],
    });

    const fixture = TestBed.createComponent(TestFormComponent);

    fixture.detectChanges();

    const field = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('#field')!;

    expect(field.textContent).toBe('a true');
    field.click();
    expect(fixture.componentInstance.choice()).toBe('b');

    fixture.componentInstance.field().reset();
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
