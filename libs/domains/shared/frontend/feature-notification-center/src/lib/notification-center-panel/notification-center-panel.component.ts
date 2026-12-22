import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, LOCALE_ID, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  NotificationCenterFacade,
  type NotificationEntry,
  type NotificationSeverity,
} from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcListToolbarComponent,
  FpcPageHeaderComponent,
  FpcSearchFieldComponent,
  FpcSidePanelComponent,
  FPC_SIDE_PANEL_OVERLAY_QUERY,
  fpcFormatRelative,
} from '@forepath/shared/frontend/ui-components';

import { NotificationPresentersService } from '../presenters/notification-presenters.service';

/** DOM id of the panel (`aria-controls` of the top-bar toggle). */
export const NOTIFICATION_CENTER_PANEL_ID = 'fpc-notification-center-panel';

const SEVERITY_ICONS: Readonly<Record<NotificationSeverity, string>> = {
  success: 'check-circle-fill',
  info: 'info-circle-fill',
  warning: 'exclamation-triangle-fill',
  danger: 'exclamation-octagon-fill',
};

/**
 * The notification center on the right (`fpc-side-panel`): everything this browser tab showed as a toast (console
 * feedback and live server events), newest first. Entries live in memory only: a reload or sign-out clears them.
 */
@Component({
  selector: 'shared-notification-center-panel',
  standalone: true,
  imports: [
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcListToolbarComponent,
    FpcPageHeaderComponent,
    FpcSearchFieldComponent,
    FpcSidePanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notification-center-panel.component.html',
  styleUrl: './notification-center-panel.component.scss',
  host: {
    class: 'notification-center',
    'data-testid': 'notification-center-panel',
    '(keydown.escape)': 'onEscape()',
  },
})
export class NotificationCenterPanelComponent {
  private readonly facade = inject(NotificationCenterFacade);
  private readonly presenters = inject(NotificationPresentersService, { optional: true });
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly panelId = NOTIFICATION_CENTER_PANEL_ID;
  protected readonly panelTitle = $localize`:@@featureNotificationCenter-title:Notifications`;
  protected readonly closeLabel = $localize`:@@featureNotificationCenter-close:Close notifications`;
  protected readonly markAllReadLabel = $localize`:@@featureNotificationCenter-markAllRead:Mark all as read`;
  protected readonly clearLabel = $localize`:@@featureNotificationCenter-clear:Clear all notifications`;
  protected readonly emptyTitle = $localize`:@@featureNotificationCenter-emptyTitle:No notifications`;
  protected readonly emptyMessage = $localize`:@@featureNotificationCenter-emptyMessage:Events and messages appear here. Events are kept for 30 days on all your devices; messages about your own actions stay in this browser tab only.`;
  protected readonly noMatchTitle = $localize`:@@featureNotificationCenter-noMatchTitle:No matching notifications`;
  protected readonly noMatchMessage = $localize`:@@featureNotificationCenter-noMatchMessage:Change the search or the filters.`;
  protected readonly searchPlaceholder = $localize`:@@featureNotificationCenter-searchPlaceholder:Search notifications`;
  protected readonly filtersTitle = $localize`:@@featureNotificationCenter-filtersTitle:Filter notifications`;
  protected readonly severityLabel = $localize`:@@featureNotificationCenter-filterSeverity:Type`;
  protected readonly anyLabel = $localize`:@@featureNotificationCenter-filterAny:All`;
  protected readonly unreadOnlyLabel = $localize`:@@featureNotificationCenter-unreadOnly:Unread only`;
  protected readonly removeLabel = $localize`:@@featureNotificationCenter-remove:Remove notification`;
  protected readonly openLabel = $localize`:@@featureNotificationCenter-open:Open`;
  protected readonly unreadLabel = $localize`:@@featureNotificationCenter-unread:Unread`;
  protected readonly resolvedLabel = $localize`:@@featureNotificationCenter-resolved:Resolved`;
  protected readonly desktopLabel = $localize`:@@featureNotificationCenter-desktopLabel:Desktop notifications`;
  protected readonly desktopHint = $localize`:@@featureNotificationCenter-desktopHint:Show warnings and errors as system notifications while this tab is in the background.`;
  protected readonly desktopDeniedHint = $localize`:@@featureNotificationCenter-desktopDenied:System notifications are blocked for this site. Allow them in the browser settings to use them.`;
  protected readonly desktopUnsupportedHint = $localize`:@@featureNotificationCenter-desktopUnsupported:This browser does not support system notifications.`;
  protected readonly severityOptions: ReadonlyArray<{ value: NotificationSeverity; label: string }> = [
    { value: 'danger', label: $localize`:@@featureNotificationCenter-severityDanger:Errors` },
    { value: 'warning', label: $localize`:@@featureNotificationCenter-severityWarning:Warnings` },
    { value: 'success', label: $localize`:@@featureNotificationCenter-severitySuccess:Successes` },
    { value: 'info', label: $localize`:@@featureNotificationCenter-severityInfo:Info` },
  ];

  protected readonly entries = toSignal(this.facade.entries$, { initialValue: [] as NotificationEntry[] });
  protected readonly unreadCount = toSignal(this.facade.unreadCount$, { initialValue: 0 });
  protected readonly desktopEnabled = toSignal(this.facade.desktopEnabled$, { initialValue: false });
  protected readonly desktopPermission = toSignal(this.facade.desktopPermission$, { initialValue: 'default' as const });

  protected readonly search = signal('');
  protected readonly severity = signal<NotificationSeverity | null>(null);
  protected readonly unreadOnly = signal(false);
  protected readonly filtersOpen = signal(false);
  protected readonly activeFilterCount = computed(() => (this.severity() ? 1 : 0) + (this.unreadOnly() ? 1 : 0));

  protected readonly visibleEntries = computed(() => {
    const query = this.search().trim().toLowerCase();
    const severity = this.severity();
    const unreadOnly = this.unreadOnly();

    return this.entries().filter((entry) => {
      if (severity && entry.severity !== severity) {
        return false;
      }

      if (unreadOnly && entry.read) {
        return false;
      }

      if (!query) {
        return true;
      }

      return [entry.title, entry.message, this.sourceLabel(entry)]
        .filter((text): text is string => !!text)
        .some((text) => text.toLowerCase().includes(query));
    });
  });

  protected readonly desktopHintText = computed(() => {
    switch (this.desktopPermission()) {
      case 'denied':
        return this.desktopDeniedHint;
      case 'unsupported':
        return this.desktopUnsupportedHint;
      default:
        return this.desktopHint;
    }
  });

  protected icon(entry: NotificationEntry): string {
    return SEVERITY_ICONS[entry.severity];
  }

  protected sourceLabel(entry: NotificationEntry): string {
    return this.presenters?.sourceLabel(entry.source) ?? '';
  }

  protected time(entry: NotificationEntry): string {
    return fpcFormatRelative(entry.occurredAt, this.locale);
  }

  protected setSeverity(value: string | null): void {
    this.severity.set((value || null) as NotificationSeverity | null);
  }

  protected clearFilters(): void {
    this.severity.set(null);
    this.unreadOnly.set(false);
  }

  protected markAllRead(): void {
    this.facade.markAllRead();
  }

  protected clear(): void {
    this.facade.clear();
  }

  protected remove(entry: NotificationEntry): void {
    this.facade.remove(entry.id, entry.persisted ? entry.eventId : null);
  }

  protected markRead(entry: NotificationEntry): void {
    if (!entry.read) {
      this.facade.markRead(entry.id);
    }
  }

  protected setDesktopEnabled(enabled: boolean): void {
    this.facade.setDesktopEnabled(enabled);
  }

  protected open(entry: NotificationEntry): void {
    if (!entry.link) {
      return;
    }

    this.facade.markRead(entry.id);
    void this.router.navigate([...entry.link.commands], { queryParams: entry.link.queryParams ?? {} });

    if (this.document.defaultView?.matchMedia?.(FPC_SIDE_PANEL_OVERLAY_QUERY).matches) {
      this.close();
    }
  }

  protected close(): void {
    this.facade.setPanelOpen(false);
  }

  /** Escape closes the panel, unless it closes an open menu inside it first. */
  protected onEscape(): void {
    if (this.host.nativeElement.querySelector('[aria-haspopup][aria-expanded="true"]')) {
      return;
    }

    this.close();
  }
}
