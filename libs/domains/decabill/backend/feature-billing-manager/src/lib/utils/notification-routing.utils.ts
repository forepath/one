import { BadRequestException } from '@nestjs/common';

import {
  NOTIFICATION_ROUTING_GROUPS,
  normalizeNotificationRoute,
  normalizeNotificationRouting,
  type NotificationRoute,
  type NotificationRouting,
} from '../constants/notification-routing.constants';

const CC_WITHOUT_RECIPIENT = 'Carbon-copy addresses need a routing email';

function hasCc(value: unknown): boolean {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const cc = (value as { cc?: unknown }).cc;

  return Array.isArray(cc) && cc.some((entry) => typeof entry === 'string' && entry.trim() !== '');
}

function hasRecipient(value: unknown): boolean {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const email = (value as { email?: unknown }).email;

  return typeof email === 'string' && email.trim() !== '';
}

/**
 * A submitted route (customer reference) in canonical form; `null` clears it. Carbon copies without a recipient are
 * refused instead of being dropped silently.
 */
export function parseNotificationRouteInput(value: unknown): NotificationRoute | null {
  if (hasCc(value) && !hasRecipient(value)) {
    throw new BadRequestException(CC_WITHOUT_RECIPIENT);
  }

  return normalizeNotificationRoute(value);
}

/** Submitted routing (profile) in canonical form; groups without a recipient are cleared. */
export function parseNotificationRoutingInput(value: unknown): NotificationRouting {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const group of NOTIFICATION_ROUTING_GROUPS) {
      const route = (value as Record<string, unknown>)[group];

      if (hasCc(route) && !hasRecipient(route)) {
        throw new BadRequestException(`${CC_WITHOUT_RECIPIENT} (${group})`);
      }
    }
  }

  return normalizeNotificationRouting(value);
}
