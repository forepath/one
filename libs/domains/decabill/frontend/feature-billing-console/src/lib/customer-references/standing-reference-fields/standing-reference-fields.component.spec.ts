import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FpcFormCheckComponent, FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { StandingReferenceFieldsComponent } from './standing-reference-fields.component';

describe('StandingReferenceFieldsComponent', () => {
  it('gives back the reference and whether every order needs one', () => {
    const fixture = TestBed.createComponent(StandingReferenceFieldsComponent);

    fixture.componentRef.setInput('standingOrderReference', null);
    fixture.detectChanges();

    fixture.debugElement.query(By.directive(FpcFormControlComponent)).triggerEventHandler('ngModelChange', 'FRAME-1');
    fixture.debugElement.query(By.directive(FpcFormCheckComponent)).triggerEventHandler('checkedChange', true);

    expect(fixture.componentInstance.standingOrderReference()).toBe('FRAME-1');
    expect(fixture.componentInstance.orderReferenceRequired()).toBe(true);
  });
});
