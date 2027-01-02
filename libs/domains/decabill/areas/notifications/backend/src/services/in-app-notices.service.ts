import { NOTICE_RULES, type NoticeRule, type NoticeRules } from '@decabill/notifications-api';
import {
  type InAppNotice,
  type InAppNotices,
  inAppUserRoom,
  type PublishedEvent,
} from '@forepath/notification-delivery-api';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable, Optional } from '@nestjs/common';

import { CUSTOMER_EVENT_LIMIT } from '../constants/notice-limits.constants';
import { STAFF_ROOM } from '../constants/notice-rooms.constants';
import { toEventMessage } from '../utils/notices.utils';

import { NoticeAudienceService } from './notice-audience.service';

/** After these events an account may belong to other rooms (role, lock or customer profile). */
const REFRESH_EVENTS: ReadonlySet<string> = new Set([
  'user.updated',
  'user.deleted',
  'customer_profile.created',
  'customer_profile.deleted',
]);

/** Which events become messages in the consoles, by the rules of the areas and contributors. */
@Injectable()
export class InAppNoticesService implements InAppNotices {
  constructor(
    private readonly audience: NoticeAudienceService,
    @Inject(NOTICE_RULES) private readonly rules: NoticeRules,
    @Optional() private readonly registrations?: RegistrationSet,
  ) {}

  async find({ type, scopeKey, clientId, data }: PublishedEvent): Promise<InAppNotice | null> {
    if (REFRESH_EVENTS.has(type)) {
      const userId = typeof data['userId'] === 'string' ? data['userId'] : data['id'];

      return typeof userId === 'string' && userId ? { refreshUserId: userId } : null;
    }

    const rule = this.findRule(type);

    if (!rule) return null;

    return {
      resolves: rule.resolves?.(data ?? {}) ?? undefined,
      message: (await this.findMessage({ type, scopeKey, clientId, data }, rule)) ?? undefined,
    };
  }

  private findRule(type: string): NoticeRule | null {
    const own = Object.hasOwn(this.rules, type) ? this.rules[type] : undefined;

    return this.registrations?.event(type)?.notice ?? own ?? null;
  }

  private async findMessage(
    { type, scopeKey, clientId, data }: PublishedEvent,
    rule: NoticeRule,
  ): Promise<NonNullable<InAppNotice['message']> | null> {
    const message = toEventMessage(type, data, rule);

    if (!message) return null;

    const { audience, severity, params, resolveKey } = message;
    const rooms = await this.findRooms(audience, scopeKey, data, clientId);

    if (!rooms) return null;

    return {
      rooms,
      draft: { type, severity, params, source: 'platform', ...(resolveKey ? { resolveKey } : {}) },
      ...(audience === 'customer'
        ? { limit: { key: `${scopeKey}:${clientId ?? 'none'}:${type}`, ...CUSTOMER_EVENT_LIMIT } }
        : {}),
    };
  }

  private async findRooms(
    audience: string,
    scopeKey: string,
    data: PublishedEvent['data'],
    clientId: string | undefined,
  ): Promise<string[] | null> {
    if (audience === 'staff') return [STAFF_ROOM];

    if (audience === 'signer') {
      const signer = data['userId'];

      return typeof signer === 'string' && signer ? [inAppUserRoom(signer)] : null;
    }

    return await runWithTenantId(scopeKey, () => this.audience.customerRooms(clientId));
  }
}
