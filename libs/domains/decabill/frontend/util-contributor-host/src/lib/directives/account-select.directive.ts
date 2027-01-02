import {
  type ComponentRef,
  Directive,
  inject,
  input,
  inputBinding,
  model,
  type OnInit,
  output,
  outputBinding,
  twoWayBinding,
  ViewContainerRef,
} from '@angular/core';

import { ACCOUNT_SELECT } from '../constants/profile-fields.tokens';
import type { AccountChoice, AccountSelect } from '../types/account-select.types';

/**
 * Shows the console's field for choosing an account:
 * `<ng-container decabillAccountSelect inputId="account" [(selectedUserId)]="userId" />`.
 */
@Directive({ selector: 'ng-container[decabillAccountSelect]', exportAs: 'decabillAccountSelect' })
export class AccountSelectDirective implements OnInit {
  private readonly component = inject(ACCOUNT_SELECT);
  private readonly container = inject(ViewContainerRef);
  private field: ComponentRef<AccountSelect> | null = null;

  readonly inputId = input.required<string>();
  readonly required = input(false);
  /** Accounts that are loaded already, to name the choice without a search. */
  readonly users = input<readonly AccountChoice[]>([]);
  /** Only accounts with one of these roles. */
  readonly roles = input<readonly string[] | null>(null);
  readonly selectedUserId = model('');
  /** `null` when the choice was removed. */
  readonly selectedUserChange = output<AccountChoice | null>();

  ngOnInit(): void {
    this.field = this.container.createComponent(this.component, {
      bindings: [
        inputBinding('inputId', this.inputId),
        inputBinding('required', this.required),
        inputBinding('users', this.users),
        inputBinding('roles', this.roles),
        twoWayBinding('selectedUserId', this.selectedUserId),
        outputBinding<AccountChoice | null>('selectedUserChange', (user) => this.selectedUserChange.emit(user)),
      ],
    });
  }

  /** Clears the search. The choice stays. */
  reset(): void {
    this.field?.instance.reset();
  }
}
