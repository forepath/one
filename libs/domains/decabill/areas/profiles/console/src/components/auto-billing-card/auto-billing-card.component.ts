import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import type { PaymentSetupReturn } from '@forepath/decabill/frontend/util-contributor-host';
import { FpcAlertComponent, FpcButtonComponent, FpcItemCardComponent } from '@forepath/shared/frontend/ui-components';
import { interval, take, takeWhile } from 'rxjs';

import {
  PAYMENT_CONFIRMATION_CHECKS,
  PAYMENT_CONFIRMATION_INTERVAL,
} from '../../constants/payment-confirmation.constants';
import { CustomerProfileFacade } from '../../state/customer-profile/customer-profile.facade';

/** Payment method of the customer, and whether invoices are paid with it on their own. */
@Component({
  selector: 'decabill-auto-billing-card',
  imports: [FpcAlertComponent, FpcButtonComponent, FpcItemCardComponent],
  templateUrl: './auto-billing-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutoBillingCardComponent {
  private readonly facade = inject(CustomerProfileFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly setup = input<PaymentSetupReturn | null>(null);

  protected readonly profile = toSignal(this.facade.getCustomerProfile$(), { initialValue: null });
  protected readonly isUpdating = toSignal(this.facade.getCustomerProfileUpdating$(), { initialValue: false });
  private readonly isDismissed = signal(false);
  protected readonly feedback = computed(() => {
    const setup = this.setup();

    if (!setup || this.isDismissed()) return null;

    if (setup.isCanceled) return 'canceled';

    return this.profile()?.hasPaymentMethodOnFile ? 'confirmed' : 'waiting';
  });

  constructor() {
    effect(() => {
      const setup = this.setup();

      this.isDismissed.set(false);

      if (setup && !setup.isCanceled) this.waitForConfirmation();
    });
  }

  protected setUp(): void {
    this.isDismissed.set(true);
    this.facade.setupAutoBilling();
  }

  protected enable(): void {
    this.facade.enableAutoBilling();
  }

  protected disable(): void {
    this.facade.disableAutoBilling();
  }

  /** The payment provider tells the server. That can take a few seconds. */
  private waitForConfirmation(): void {
    this.facade.loadCustomerProfile();
    interval(PAYMENT_CONFIRMATION_INTERVAL)
      .pipe(
        take(PAYMENT_CONFIRMATION_CHECKS),
        takeWhile(() => this.feedback() === 'waiting'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.facade.loadCustomerProfile());
  }
}
