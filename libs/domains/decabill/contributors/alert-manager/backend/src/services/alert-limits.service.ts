import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import {
  ALERT_CODES_PER_ADDRESS_DAY,
  ALERT_CODES_PER_ADDRESS_HOUR,
  ALERT_CODES_PER_USER_DAY,
  ALERT_PAUSE_ENDS_PER_HOUR,
} from '../constants/alert-manager.constants';
import { ALERT_SETTINGS } from '../constants/alert-manager.settings';
import { AlertCountersRepository } from '../repositories/alert-counters.repository';
import { hashMailbox, mailboxOf } from '../utils/alert-address.utils';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Limits that stay when channels are deleted and created again. */
@Injectable()
export class AlertLimitsService {
  constructor(
    private readonly counters: AlertCountersRepository,
    @Inject(ALERT_SETTINGS.token) private readonly settings: SettingsOf<typeof ALERT_SETTINGS>,
  ) {}

  /** One more message of the customer, over all channels. */
  async takeMessage(userId: string, now = new Date()): Promise<boolean> {
    return await this.counters.take(`messages:${userId}`, this.settings.customerMessagesPerHour, HOUR_MS, now);
  }

  /** One more pause of a channel ended by a new address. */
  async takePauseEnd(userId: string, now = new Date()): Promise<boolean> {
    return await this.counters.take(`pause-ends:${userId}`, ALERT_PAUSE_ENDS_PER_HOUR, HOUR_MS, now);
  }

  /**
   * One more code to an address nobody confirmed yet: it may belong to a stranger. The limit of the address does not
   * apply to the customer's own login email, so nobody else can use it up.
   */
  async takeCode(userId: string, email: string, loginEmail: string | null, now = new Date()): Promise<boolean> {
    // The customer first: who is over the own limit must not use up the one of the address.
    if (!(await this.counters.take(`codes:user:${userId}`, ALERT_CODES_PER_USER_DAY, DAY_MS, now))) return false;

    if (loginEmail && mailboxOf(loginEmail) === mailboxOf(email)) return true;

    const address = hashMailbox(getTenantIdOrDefault(), email);

    return (
      (await this.counters.take(`codes:hour:${address}`, ALERT_CODES_PER_ADDRESS_HOUR, HOUR_MS, now)) &&
      (await this.counters.take(`codes:day:${address}`, ALERT_CODES_PER_ADDRESS_DAY, DAY_MS, now))
    );
  }

  async cleanUp(now: Date): Promise<void> {
    await this.counters.deleteExpired(now);
  }
}
