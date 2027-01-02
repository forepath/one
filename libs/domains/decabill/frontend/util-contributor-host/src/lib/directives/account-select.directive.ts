import {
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

import { ACCOUNT_SELECT } from '../constants/account-select.tokens';
import type { AccountChoice } from '../types/account-select.types';

/**
 * Shows the console's field for choosing an account:
 * `<ng-container decabillAccountSelect inputId="signer" [roles]="['admin']" [(selectedUserId)]="userId" />`.
 */
@Directive({ selector: 'ng-container[decabillAccountSelect]' })
export class AccountSelectDirective implements OnInit {
  private readonly component = inject(ACCOUNT_SELECT);
  private readonly container = inject(ViewContainerRef);

  readonly inputId = input.required<string>();
  /** Only accounts with one of these roles, `null` for all. */
  readonly roles = input<readonly string[] | null>(null);
  /** Known accounts, so that the chosen one is shown without another request. */
  readonly users = input<readonly AccountChoice[]>([]);
  readonly required = input(false);
  readonly selectedUserId = model('');
  /** `null` when the choice was removed. */
  readonly selectedUserChange = output<AccountChoice | null>();

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('inputId', this.inputId),
        inputBinding('roles', this.roles),
        inputBinding('users', this.users),
        inputBinding('required', this.required),
        twoWayBinding('selectedUserId', this.selectedUserId),
        outputBinding<AccountChoice | null>('selectedUserChange', (user) => this.selectedUserChange.emit(user)),
      ],
    });
  }
}
