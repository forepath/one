import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { emptyCustomerReferencesForm } from '@decabill/profiles-api';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';
import { of } from 'rxjs';

import { CustomerReferencesService } from '../../services/customer-references.service';

import { CustomerReferencesOrderFormComponent } from './customer-references-order-form.component';

describe('CustomerReferencesOrderFormComponent', () => {
  it('takes a document only together with an order reference', () => {
    TestBed.configureTestingModule({
      imports: [CustomerReferencesOrderFormComponent],
      providers: [{ provide: CustomerReferencesService, useValue: { list: () => of({ items: [], total: 0 }) } }],
    });

    const fixture = TestBed.createComponent(CustomerReferencesOrderFormComponent);
    const document = (): FpcFormControlComponent =>
      fixture.debugElement
        .queryAll(By.directive(FpcFormControlComponent))
        .map(({ componentInstance }) => componentInstance as FpcFormControlComponent)
        .find((control) => control.controlId() === 'orderReferencesDocument') as FpcFormControlComponent;

    fixture.detectChanges();
    expect(document().disabled()).toBe(true);

    fixture.componentRef.setInput('value', { ...emptyCustomerReferencesForm(), orderReference: 'PO-1' });
    fixture.detectChanges();
    expect(document().disabled()).toBe(false);
  });
});
