import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NotificationPreferencesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import { FpcFormSwitchComponent } from '@forepath/shared/frontend/ui-components';
import { distinctUntilChanged } from 'rxjs';

/**
 * "Customer events" switch of admins and managers (live notifications about customers' services, payments and
 * documents), shown in the notification center next to the desktop notifications. Hidden for customers and until the
 * stored preference is loaded.
 */
@Component({
  selector: 'framework-customer-events-preference',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcFormSwitchComponent],
  templateUrl: './customer-events-preference.component.html',
})
export class CustomerEventsPreferenceComponent {
  private readonly facade = inject(NotificationPreferencesFacade);
  private readonly notify = inject(NotifyService);

  protected readonly label = $localize`:@@decabillNotifications-customerEventsLabel:Customer events`;
  protected readonly hint = $localize`:@@decabillNotifications-customerEventsHint:Receive live notifications about customers' services, payments and documents.`;

  protected readonly isStaff = toSignal(inject(AuthenticationFacade).canAccessBillingAdministration$, {
    initialValue: false,
  });
  protected readonly preferences = toSignal(this.facade.preferences$, { initialValue: null });
  protected readonly saving = toSignal(this.facade.saving$, { initialValue: false });

  private lastSaved: boolean | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    inject(AuthenticationFacade)
      .canAccessBillingAdministration$.pipe(distinctUntilChanged(), takeUntilDestroyed(destroyRef))
      .subscribe((staff) => (staff ? this.facade.load() : this.facade.clear()));

    watchMutationFeedback({
      loading$: this.facade.saving$,
      error$: this.facade.saveError$,
      notify: this.notify,
      destroyRef,
      success: () =>
        this.lastSaved === null
          ? null
          : this.lastSaved
            ? $localize`:@@decabillNotifications-customerEventsOn:You will receive live notifications about customer events.`
            : $localize`:@@decabillNotifications-customerEventsOff:You will no longer receive live notifications about customer events.`,
    });
  }

  protected setCustomerEvents(value: boolean): void {
    this.lastSaved = value;
    this.facade.update({ customerEvents: value });
  }
}
