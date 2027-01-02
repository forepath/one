import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { resolvePublicWebhookAddresses } from '@forepath/shared/backend/util-webhook';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import {
  ALERT_ADDRESS_CHECK_TIMEOUT_MS,
  ALERT_ADDRESS_CHECKS_AT_ONCE,
  ALERT_CODE_MAX_ATTEMPTS,
  ALERT_CODE_TTL_MS,
} from '../constants/alert-manager.constants';
import { ALERT_SETTINGS } from '../constants/alert-manager.settings';
import { type AlertChannelDto, CreateAlertChannelDto, UpdateAlertChannelDto } from '../dto/alert-manager.dto';
import type { AlertChannelEntity } from '../entities/alert-channel.entity';
import { AlertChannelsRepository } from '../repositories/alert-channels.repository';
import { AlertPresetsRepository } from '../repositories/alert-presets.repository';
import { AlertRulesRepository } from '../repositories/alert-rules.repository';
import type { AlertActor } from '../types/alert-access.types';
import type { AlertCreatableChannelKind } from '../types/alert-manager.types';
import { channelAddressLabel, createSigningSecret, normalizeChannelTarget } from '../utils/alert-channel.utils';
import {
  alertCodeRecent,
  assertAlertCodeNotRecent,
  generateAlertCode,
  isAlertCode,
} from '../utils/alert-confirmation-code.utils';
import { alertBadRequest, alertConflict } from '../utils/alert-errors.utils';
import { normalizeAlertName } from '../utils/alert-name.utils';
import { CustomerShare } from '../utils/customer-share.utils';

import { AlertAccessService } from './alert-access.service';
import { AlertDeliveryService } from './alert-delivery.service';
import { AlertEmailService } from './alert-email.service';
import { AlertEventsService } from './alert-events.service';
import { AlertLimitsService } from './alert-limits.service';

/** Channels of customers. Addresses of webhooks and chats are write-only: only their host is ever returned. */
@Injectable()
export class AlertChannelsService {
  private readonly addressChecks = new CustomerShare(ALERT_ADDRESS_CHECKS_AT_ONCE);

  constructor(
    private readonly channels: AlertChannelsRepository,
    private readonly rules: AlertRulesRepository,
    private readonly presets: AlertPresetsRepository,
    private readonly access: AlertAccessService,
    private readonly deliveries: AlertDeliveryService,
    private readonly emails: AlertEmailService,
    private readonly events: AlertEventsService,
    private readonly limits: AlertLimitsService,
    @Inject(ALERT_SETTINGS.token) private readonly settings: SettingsOf<typeof ALERT_SETTINGS>,
  ) {}

  async list(actor: AlertActor, userId?: string): Promise<AlertChannelDto[]> {
    if (actor.asAdmin && !userId) return await this.toDtos(await this.channels.listAll());

    return await this.listOf(this.access.ownerOf(actor, userId));
  }

  async listOf(userId: string): Promise<AlertChannelDto[]> {
    await this.channels.ensureLogin(userId);

    return await this.toDtos(await this.channels.listByUser(userId));
  }

  async create(dto: CreateAlertChannelDto, actor: AlertActor): Promise<AlertChannelDto> {
    const userId = this.access.ownerOf(actor, dto.userId);

    await this.access.assertAvailable(actor);
    await this.access.assertCustomer(actor, userId);
    await this.channels.ensureLogin(userId);

    const max = this.settings.maxChannels;

    // The login email does not count.
    if ((await this.channels.listByUser(userId)).length > max) {
      throw alertConflict('too_many_channels', `At most ${max} channels are allowed`);
    }

    const name = normalizeAlertName(dto.name);
    const target = normalizeChannelTarget(dto.kind, dto);

    await this.assertReachableAddress(userId, target.url);

    const confirmation =
      dto.kind === 'email' ? await this.newCode(userId, target.email ?? '') : { confirmedAt: new Date() };
    const row = await this.channels.create({
      userId,
      kind: dto.kind,
      name,
      target,
      sendResolved: dto.sendResolved ?? true,
      ...confirmation,
    });

    if (row.kind === 'email') await this.sendCode(row);

    await this.audit(row, actor, 'create');

    return {
      ...(await this.toDto(row)),
      ...(target.signingSecret ? { signingSecret: target.signingSecret } : {}),
    };
  }

  async update(id: string, dto: UpdateAlertChannelDto, actor: AlertActor): Promise<AlertChannelDto> {
    const row = await this.require(id, actor);
    const changes: Partial<AlertChannelEntity> = {};

    await this.access.assertAvailable(actor);

    if (dto.name !== undefined && row.kind !== 'login_email') changes.name = normalizeAlertName(dto.name);

    if (dto.sendResolved !== undefined) changes.sendResolved = dto.sendResolved;

    if (dto.enabled !== undefined) changes.enabled = dto.enabled;

    let addressChanged = false;

    if (row.kind !== 'login_email' && (dto.email || dto.url)) {
      const target = normalizeChannelTarget(row.kind as AlertCreatableChannelKind, dto, row.target);

      addressChanged = target.email !== row.target.email || target.url !== row.target.url;

      if (addressChanged) {
        // Codes go to addresses that are not confirmed yet: never more than one per 30 seconds.
        if (row.kind === 'email') assertAlertCodeNotRecent(row, new Date());

        await this.assertReachableAddress(row.userId, target.url);
        changes.target = target;
        Object.assign(changes, { lastStatus: null, lastError: null, lastSentAt: null });

        // The failures still count: when the new address does not answer either, the channel pauses again at once.
        if (row.pausedUntil && (await this.limits.takePauseEnd(row.userId))) changes.pausedUntil = null;

        // Address and code change in one step: there is never a code for another address than the stored one.
        if (row.kind === 'email') Object.assign(changes, await this.newCode(row.userId, target.email ?? ''));
      }
    }

    if (addressChanged && row.kind === 'email') {
      await this.changeConfirmation(row, changes);
      await this.sendCode(row);
    } else if (Object.keys(changes).length > 0) {
      await this.channels.update(row.id, changes);
      Object.assign(row, changes);
    }

    await this.audit(row, actor, 'update');

    return await this.toDto(row);
  }

  async setDefault(id: string, actor: AlertActor): Promise<AlertChannelDto> {
    const row = await this.require(id, actor);

    await this.access.assertAvailable(actor);

    if (!row.confirmedAt) throw alertConflict('channel_unconfirmed', 'Confirm the email address first');

    await this.channels.setDefault(row.userId, row.id);
    row.isDefault = true;
    await this.audit(row, actor, 'set_default');

    return await this.toDto(row);
  }

  /** Rules that used the channel fall back to the default channel when no other one is left. */
  async remove(id: string, actor: AlertActor): Promise<void> {
    const row = await this.require(id, actor);

    if (row.kind === 'login_email') {
      throw alertConflict('login_channel', 'The login email cannot be deleted. Switch it off instead.');
    }

    const without = (ids: string[]): string[] | null => {
      const left = ids.filter((entry) => entry !== row.id);

      return left.length > 0 ? left : null;
    };

    for (const rule of await this.rules.listByUser(row.userId)) {
      if (rule.channelIds?.includes(row.id)) {
        await this.rules.update(rule.id, { channelIds: without(rule.channelIds) });
      }
    }

    for (const preset of await this.presets.listOwnedBy(row.userId)) {
      if (!preset.rules.some((rule) => rule.channelIds?.includes(row.id))) continue;

      preset.rules = preset.rules.map((rule) =>
        rule.channelIds?.includes(row.id) ? { ...rule, channelIds: without(rule.channelIds) } : rule,
      );
      await this.presets.save(preset);
    }

    await this.channels.delete(row.id);

    if (row.isDefault) {
      await this.channels.ensureLogin(row.userId);

      const login = (await this.channels.listByUser(row.userId)).find((channel) => channel.kind === 'login_email');

      if (login) await this.channels.setDefault(row.userId, login.id);
    }

    await this.audit(row, actor, 'delete');
  }

  /** Sends a new code to an unconfirmed address (at most every 30 seconds). */
  async requestCode(id: string, actor: AlertActor): Promise<AlertChannelDto> {
    const row = await this.require(id, actor);

    await this.access.assertAvailable(actor);

    if (row.kind === 'email' && !row.confirmedAt) {
      assertAlertCodeNotRecent(row, new Date());
      await this.changeConfirmation(row, await this.newCode(row.userId, row.target.email ?? ''));
      await this.sendCode(row);
    }

    return await this.toDto(row);
  }

  async confirm(id: string, code: string, actor: AlertActor, now = new Date()): Promise<AlertChannelDto> {
    const row = await this.require(id, actor);

    if (row.confirmedAt) return await this.toDto(row);

    const fresh = !!row.confirmationSentAt && now.getTime() - row.confirmationSentAt.getTime() < ALERT_CODE_TTL_MS;

    // The attempt counts before the comparison.
    if (!fresh || !(await this.channels.takeConfirmationAttempt(row.id, ALERT_CODE_MAX_ATTEMPTS))) {
      throw alertBadRequest('code_expired', 'The code is no longer valid. Request a new one.');
    }

    if (!isAlertCode(code, row.confirmationCode)) {
      throw alertBadRequest('code_invalid', 'The code is not correct');
    }

    const changes = { confirmedAt: now, confirmationCode: null, confirmationSentAt: null, confirmationAttempts: 0 };

    // The address or the code changed since the row was read: this code belongs to the former address.
    if (!(await this.channels.updateConfirmation(row, changes))) {
      throw alertBadRequest('code_expired', 'The code is no longer valid. Request a new one.');
    }

    Object.assign(row, changes);
    await this.audit(row, actor, 'confirm');

    return await this.toDto(row);
  }

  /** New signing secret of a webhook; the old one ends at once. */
  async rotateSecret(id: string, actor: AlertActor): Promise<AlertChannelDto> {
    const row = await this.require(id, actor);

    if (row.kind !== 'webhook') throw new BadRequestException('Only webhooks have a signing secret');

    const signingSecret = createSigningSecret();

    row.target = { ...row.target, signingSecret };
    await this.channels.update(row.id, { target: row.target });
    await this.audit(row, actor, 'rotate_secret');

    return { ...(await this.toDto(row)), signingSecret };
  }

  /** Queues a test message; its result shows as the last delivery of the channel. */
  async test(id: string, actor: AlertActor): Promise<void> {
    const row = await this.require(id, actor);

    await this.access.assertAvailable(actor);

    if (!row.confirmedAt) throw alertConflict('channel_unconfirmed', 'Confirm the email address first');

    await this.deliveries.queueTest(row);
    await this.audit(row, actor, 'test');
  }

  /** Channels a rule names must belong to its customer. */
  async assertChannels(userId: string, ids: string[] | null | undefined): Promise<string[] | null> {
    if (!ids) return null;

    const unique = [...new Set(ids)];

    if ((await this.channels.listOfUser(userId, unique)).length !== unique.length) {
      throw new BadRequestException('Unknown alert channel');
    }

    return unique;
  }

  /** Refuses private, loopback and unresolvable addresses (checked again on every request). */
  private async assertReachableAddress(userId: string, url: string | undefined): Promise<void> {
    if (!url) return;

    const busy = (): Error =>
      alertConflict('address_check_busy', 'Other addresses are being checked. Try again in a moment.');

    await this.addressChecks.run(userId, busy, async () => {
      try {
        await resolvePublicWebhookAddresses(url, AbortSignal.timeout(ALERT_ADDRESS_CHECK_TIMEOUT_MS));
      } catch {
        throw alertBadRequest('address_refused', 'This address cannot be reached from the internet');
      }
    });
  }

  /** A new code for the address, within the limits for code emails. */
  private async newCode(
    userId: string,
    email: string,
  ): Promise<
    Pick<AlertChannelEntity, 'confirmedAt' | 'confirmationCode' | 'confirmationSentAt' | 'confirmationAttempts'>
  > {
    if (!(await this.limits.takeCode(userId, email, await this.emails.loginEmail(userId)))) {
      throw alertConflict('code_limit', 'Too many codes were requested. Try again later.');
    }

    return {
      confirmedAt: null,
      confirmationCode: generateAlertCode(),
      confirmationSentAt: new Date(),
      confirmationAttempts: 0,
    };
  }

  private async changeConfirmation(row: AlertChannelEntity, changes: Partial<AlertChannelEntity>): Promise<void> {
    // Another request was faster and has sent a code.
    if (!(await this.channels.updateConfirmation(row, changes))) throw alertCodeRecent();

    Object.assign(row, changes);
  }

  private async sendCode(row: AlertChannelEntity): Promise<void> {
    await this.emails.sendCode(
      row.target.email ?? '',
      row.confirmationCode ?? '',
      await this.emails.language(row.userId),
      `${row.id}-${row.confirmationSentAt?.getTime()}`,
    );
  }

  private async require(id: string, actor: AlertActor): Promise<AlertChannelEntity> {
    const row = await this.channels.findById(id);

    if (!row || (actor.asAdmin !== true && row.userId !== actor.userId)) {
      throw new NotFoundException('Alert channel not found');
    }

    return row;
  }

  private async audit(row: AlertChannelEntity, actor: AlertActor, action: string): Promise<void> {
    await this.events.record(row.userId, actor, {
      resourceType: 'channel',
      action,
      resourceId: row.id,
      context: { kind: row.kind },
    });
  }

  private async toDtos(rows: AlertChannelEntity[]): Promise<AlertChannelDto[]> {
    return await Promise.all(rows.map((row) => this.toDto(row)));
  }

  private async toDto(row: AlertChannelEntity): Promise<AlertChannelDto> {
    return {
      id: row.id,
      userId: row.userId,
      kind: row.kind,
      name: row.name,
      address: channelAddressLabel(
        row.kind,
        row.target,
        row.kind === 'login_email' ? await this.emails.loginEmail(row.userId) : null,
      ),
      isDefault: row.isDefault,
      enabled: row.enabled,
      sendResolved: row.sendResolved,
      confirmed: row.confirmedAt !== null,
      lastStatus: row.lastStatus ?? null,
      lastError: row.lastError ?? null,
      lastSentAt: row.lastSentAt?.toISOString() ?? null,
      pausedUntil: row.pausedUntil && row.pausedUntil.getTime() > Date.now() ? row.pausedUntil.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
