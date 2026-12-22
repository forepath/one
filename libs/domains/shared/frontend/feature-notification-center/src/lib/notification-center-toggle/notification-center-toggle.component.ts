import { ChangeDetectionStrategy, Component, LOCALE_ID, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NotificationCenterFacade } from '@forepath/shared/frontend/data-access-notification-center';
import { FpcBadgeComponent, FpcButtonComponent, fpcPlural } from '@forepath/shared/frontend/ui-components';

import { NOTIFICATION_CENTER_PANEL_ID } from '../notification-center-panel/notification-center-panel.component';

/** Top-bar toggle of the notification center: a bell chip with the number of unread notifications. */
@Component({
  selector: 'shared-notification-center-toggle',
  standalone: true,
  imports: [FpcBadgeComponent, FpcButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notification-center-toggle.component.html',
  styleUrl: './notification-center-toggle.component.scss',
})
export class NotificationCenterToggleComponent {
  private readonly facade = inject(NotificationCenterFacade);
  private readonly locale = inject(LOCALE_ID);

  protected readonly panelId = NOTIFICATION_CENTER_PANEL_ID;
  protected readonly open = toSignal(this.facade.panelOpen$, { initialValue: false });
  protected readonly count = toSignal(this.facade.unreadCount$, { initialValue: 0 });
  protected readonly countText = computed(() => (this.count() > 99 ? '99+' : String(this.count())));
  protected readonly title = computed(() =>
    this.count() > 0
      ? fpcPlural(
          this.count(),
          {
            one: $localize`:@@featureNotificationCenter-toggleTitleOne:Notifications: {count} unread`,
            other: $localize`:@@featureNotificationCenter-toggleTitleOther:Notifications: {count} unread`,
          },
          this.locale,
        )
      : $localize`:@@featureNotificationCenter-toggleTitleNone:Notifications`,
  );

  protected toggle(): void {
    this.facade.togglePanel();
  }
}
