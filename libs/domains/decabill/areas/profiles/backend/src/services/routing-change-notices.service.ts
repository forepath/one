import {
  NotificationRoutingGroup,
  changedNotificationRoutingGroups,
  normalizeNotificationRoute,
  normalizeNotificationRouting,
} from '@decabill/notifications-api';
import { Injectable } from '@nestjs/common';

import { RoutingNoticeEmailsService } from './routing-notice-emails.service';

/**
 * Warns a customer when emails go elsewhere, so that nobody redirects invoices unnoticed. What was saved stays saved
 * when the warning cannot be sent.
 */
@Injectable()
export class RoutingChangeNoticesService {
  constructor(private readonly emails: RoutingNoticeEmailsService) {}

  /** `previousEmail` gets the warning, because the one in the profile can be new as well. */
  async announceProfile(
    userId: string,
    previous: unknown,
    next: unknown,
    previousEmail?: string | null,
  ): Promise<void> {
    const changed = changedNotificationRoutingGroups(
      normalizeNotificationRouting(previous),
      normalizeNotificationRouting(next),
    );

    await this.send(userId, changed, previousEmail);
  }

  /** The route of a reference is for invoices, which takes emails about payments with it. */
  async announceReference(
    { userId, value }: { userId: string; value: string },
    previous: unknown,
    next: unknown,
  ): Promise<void> {
    const changed = changedNotificationRoutingGroups(
      { [NotificationRoutingGroup.INVOICING]: normalizeNotificationRoute(previous) ?? undefined },
      { [NotificationRoutingGroup.INVOICING]: normalizeNotificationRoute(next) ?? undefined },
    );

    if (changed.length === 0) return;

    await this.send(userId, [NotificationRoutingGroup.INVOICING, NotificationRoutingGroup.PAYMENTS], null, value);
  }

  private async send(
    userId: string,
    groups: NotificationRoutingGroup[],
    previousEmail?: string | null,
    referenceValue?: string,
  ): Promise<void> {
    if (groups.length === 0) return;

    try {
      await this.emails.send(userId, groups, previousEmail, referenceValue);
    } catch {
      // The change itself is saved.
    }
  }
}
