import { ChangeDetectionStrategy, Component, input, model, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CUSTOMER_SELECT } from '../constants/customer-select.tokens';

import { CustomerSelectDirective } from './customer-select.directive';

@Component({
  selector: 'decabill-test-select',
  template: '<button [id]="inputId()" (click)="selectedUserId.set(\'user-2\')">{{ selectedUserId() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

@Component({
  selector: 'decabill-test-form',
  imports: [CustomerSelectDirective],
  template: '<ng-container decabillCustomerSelect inputId="owner" [(selectedUserId)]="userId" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestFormComponent {
  readonly userId = signal('user-1');
}

describe('CustomerSelectDirective', () => {
  it('shows the field of the console and passes the choice on', () => {
    TestBed.configureTestingModule({
      imports: [TestFormComponent],
      providers: [{ provide: CUSTOMER_SELECT, useValue: TestSelectComponent }],
    });

    const fixture = TestBed.createComponent(TestFormComponent);

    fixture.detectChanges();

    const field = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('#owner')!;

    expect(field.textContent).toBe('user-1');
    field.click();
    expect(fixture.componentInstance.userId()).toBe('user-2');

    fixture.componentInstance.userId.set('');
    fixture.detectChanges();
    expect(field.textContent).toBe('');
  });
});
