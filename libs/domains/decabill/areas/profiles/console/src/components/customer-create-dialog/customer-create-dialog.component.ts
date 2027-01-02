import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { type NotificationRoutingForm, toNotificationRoutingForm } from '@decabill/notifications-api';
import { AccountSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import type { UserResponseDto } from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import type { CreateAdminCustomerProfileDto } from '../../types/profile-requests.types';
import { emptyCustomerForm, toCustomerRequest } from '../../utils/customer-form.utils';
import { isEinvoiceEndpointValid } from '../../utils/einvoice-settings.utils';
import { CustomerProfileFieldsComponent } from '../customer-profile-fields/customer-profile-fields.component';

/** Profile for an account that has none yet. It stays open with everything typed when saving fails. */
@Component({
  selector: 'decabill-customer-create-dialog',
  imports: [
    AccountSelectDirective,
    CustomerProfileFieldsComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './customer-create-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerCreateDialogComponent {
  readonly open = model(false);
  /** Accounts without a profile. */
  readonly users = input<readonly UserResponseDto[]>([]);
  readonly saving = input(false);
  readonly error = input<string | null>(null);

  readonly created = output<CreateAdminCustomerProfileDto>();

  readonly form = signal(emptyCustomerForm());
  readonly routing = signal<NotificationRoutingForm>(toNotificationRoutingForm(null));

  private readonly userSelect = viewChild<AccountSelectDirective>('userSelect');

  constructor() {
    effect(() => {
      if (!this.open()) return;

      this.form.set(emptyCustomerForm());
      this.routing.set(toNotificationRoutingForm(null));
      untracked(this.userSelect)?.reset();
    });
  }

  submit(): void {
    const form = this.form();

    if (!form.userId || !isEinvoiceEndpointValid(form.einvoiceEndpoint)) return;

    this.created.emit({ userId: form.userId, ...toCustomerRequest(form, this.routing()) });
  }
}
