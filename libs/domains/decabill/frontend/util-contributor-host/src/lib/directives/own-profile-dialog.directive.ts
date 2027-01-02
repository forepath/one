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

import { OWN_PROFILE_DIALOG } from '../constants/profile-fields.tokens';
import type { PaymentSetupReturn } from '../types/payment-setup.types';

/**
 * The dialog for the own customer profile:
 * `<ng-container decabillOwnProfileDialog [(open)]="profileOpen" />`.
 */
@Directive({ selector: 'ng-container[decabillOwnProfileDialog]' })
export class OwnProfileDialogDirective implements OnInit {
  private readonly component = inject(OWN_PROFILE_DIALOG);
  private readonly container = inject(ViewContainerRef);

  readonly open = model(false);
  readonly paymentSetupReturn = input<PaymentSetupReturn | null>(null);

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [twoWayBinding('open', this.open), inputBinding('paymentSetupReturn', this.paymentSetupReturn)],
    });
  }
}
