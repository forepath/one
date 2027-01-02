import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { SupplierOrderReferencesFieldsComponent } from './supplier-order-references-fields.component';

describe('SupplierOrderReferencesFieldsComponent', () => {
  it('gives back our order, its date and the buyer reference', () => {
    const fixture = TestBed.createComponent(SupplierOrderReferencesFieldsComponent);

    fixture.detectChanges();

    const [order, date, buyer] = fixture.debugElement.queryAll(By.directive(FpcFormControlComponent));

    order.triggerEventHandler('ngModelChange', 'PO-1');
    date.triggerEventHandler('ngModelChange', '2026-11-01');
    buyer.triggerEventHandler('ngModelChange', 'B-1');

    const { orderReference, orderDate, buyerReference } = fixture.componentInstance;

    expect([orderReference(), orderDate(), buyerReference()]).toEqual(['PO-1', '2026-11-01', 'B-1']);
  });
});
