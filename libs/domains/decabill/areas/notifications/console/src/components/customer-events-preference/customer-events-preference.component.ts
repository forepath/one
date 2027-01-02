import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService, watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import { FpcFormSwitchComponent } from '@forepath/shared/frontend/ui-components';
import { distinctUntilChanged } from 'rxjs';

import { NotificationPreferencesFacade } from '../../state/notification-preferences/notification-preferences.facade';

/**
 * "Customer events" switch of admins and managers (live notifications about customers' services, payments and
 * documents), shown in the notification center next to the desktop notifications. Hidden for customers and until the
 * stored preference is loaded.
 */
@Component({
  selector: 'decabill-customer-events-preference',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcFormSwitchComponent],
  templateUrl: './customer-events-preference.component.html',
})
export class CustomerEventsPreferenceComponent {
  private readonly facade = inject(NotificationPreferencesFacade);
  private readonly notify = inject(NotifyService);

  protected readonly label = $localize`:@@notifications-customer-events-Label:Customer events`;
  protected readonly hint = $localize`:@@notifications-customer-events-Hint:Receive live notifications about customers' services, payments and documents.`;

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
            ? $localize`:@@notifications-customer-events-On:You will receive live notifications about customer events.`
            : $localize`:@@notifications-customer-events-Off:You will no longer receive live notifications about customer events.`,
    });
  }

  protected setCustomerEvents(value: boolean): void {
    this.lastSaved = value;
    this.facade.update({ customerEvents: value });
  }
}
