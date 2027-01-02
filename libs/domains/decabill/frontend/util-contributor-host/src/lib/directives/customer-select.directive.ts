import {
  Directive,
  inject,
  input,
  inputBinding,
  model,
  type OnInit,
  twoWayBinding,
  ViewContainerRef,
} from '@angular/core';

import { CUSTOMER_SELECT } from '../constants/customer-select.tokens';

/**
 * Shows the console's field for choosing a customer:
 * `<ng-container decabillCustomerSelect inputId="owner" [(selectedUserId)]="userId" />`.
 */
@Directive({ selector: 'ng-container[decabillCustomerSelect]' })
export class CustomerSelectDirective implements OnInit {
  private readonly component = inject(CUSTOMER_SELECT);
  private readonly container = inject(ViewContainerRef);

  readonly inputId = input.required<string>();
  readonly selectedUserId = model('');

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [inputBinding('inputId', this.inputId), twoWayBinding('selectedUserId', this.selectedUserId)],
    });
  }
}
