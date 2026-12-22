import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  NotificationCenterFacade,
  type NotificationEntry,
} from '@forepath/shared/frontend/data-access-notification-center';
import { FpcToastComponent, FpcToastContainerComponent } from '@forepath/shared/frontend/ui-components';

/**
 * Shows the toasts of the notification center (top right, below the top bar). Success and info close on their own
 * (hover / focus pauses), errors stay until closed; every toast stays available in the notification center.
 */
@Component({
  selector: 'shared-notification-toast-host',
  standalone: true,
  imports: [FpcToastComponent, FpcToastContainerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notification-toast-host.component.html',
  styleUrl: './notification-toast-host.component.scss',
})
export class NotificationToastHostComponent {
  private readonly facade = inject(NotificationCenterFacade);
  private readonly router = inject(Router);

  protected readonly toasts = toSignal(this.facade.toasts$, { initialValue: [] as NotificationEntry[] });
  protected readonly queued = toSignal(this.facade.queuedToastCount$, { initialValue: 0 });

  protected readonly openLabel = $localize`:@@featureNotificationCenter-toastOpen:Open`;
  protected readonly closeLabel = $localize`:@@featureNotificationCenter-toastClose:Close notification`;

  protected meta(entry: NotificationEntry): string | null {
    return entry.count > 1 ? `${entry.count}×` : null;
  }

  protected queuedText(count: number): string {
    return $localize`:@@featureNotificationCenter-toastQueued:+${count}:count: more`;
  }

  protected dismiss(entry: NotificationEntry): void {
    this.facade.dismissToast(entry.id);
  }

  protected open(entry: NotificationEntry): void {
    if (!entry.link) {
      return;
    }

    this.facade.markRead(entry.id);
    this.facade.dismissToast(entry.id);
    void this.router.navigate([...entry.link.commands], { queryParams: entry.link.queryParams ?? {} });
  }
}
