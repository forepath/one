import { ChangeDetectionStrategy, Component, input, model, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ACCOUNT_SELECT } from '../constants/account-select.tokens';
import type { AccountChoice } from '../types/account-select.types';

import { AccountSelectDirective } from './account-select.directive';

@Component({
  selector: 'decabill-test-select',
  template:
    '<button [id]="inputId()" (click)="choose()">{{ selectedUserId() }} {{ roles() }} {{ required() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestSelectComponent {
  readonly inputId = input('');
  readonly roles = input<readonly string[] | null>(null);
  readonly users = input<readonly AccountChoice[]>([]);
  readonly required = input(false);
  readonly selectedUserId = model('');
  readonly selectedUserChange = output<AccountChoice | null>();

  choose(): void {
    this.selectedUserId.set('user-2');
    this.selectedUserChange.emit({ id: 'user-2', email: 'two@example.com' });
  }
}

@Component({
  selector: 'decabill-test-form',
  imports: [AccountSelectDirective],
  template: `<ng-container
    decabillAccountSelect
    inputId="signer"
    [roles]="['admin']"
    [required]="true"
    [(selectedUserId)]="userId"
    (selectedUserChange)="user.set($event)"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestFormComponent {
  readonly userId = signal('user-1');
  readonly user = signal<AccountChoice | null>(null);
}

describe('AccountSelectDirective', () => {
  it('shows the field of the console and passes the choice on', () => {
    TestBed.configureTestingModule({ providers: [{ provide: ACCOUNT_SELECT, useValue: TestSelectComponent }] });
    const fixture = TestBed.createComponent(TestFormComponent);

    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('#signer');

    expect(button?.textContent).toBe('user-1 admin true');
    button?.click();
    expect(fixture.componentInstance.userId()).toBe('user-2');
    expect(fixture.componentInstance.user()).toEqual({ id: 'user-2', email: 'two@example.com' });
  });
});
