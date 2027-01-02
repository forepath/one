import { TestBed } from '@angular/core/testing';

import { ReferencePartStubComponent } from './reference-part-stub.component';

it('takes the references of a form', () => {
  const fixture = TestBed.createComponent(ReferencePartStubComponent);

  fixture.componentRef.setInput('value', { order: 'PO-1' });

  expect(fixture.componentInstance.value()).toEqual({ order: 'PO-1' });
});
