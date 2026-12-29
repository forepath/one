import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { CustomerCloudAccountStatus } from '../../../cloud-accounts/constants/customer-cloud.constants';
import type { DnsZoneEntity } from '../../../dns/entities/dns-zone.entity';
import { DnsZoneGrantsRepository } from '../../../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../../../dns/repositories/dns-zones.repository';
import { CustomerDnsAccountsService } from '../../../dns/services/customer-dns-accounts.service';
import { DnsZonesService } from '../../../dns/services/dns-zones.service';
import { BillingEmailPublisher } from '../../../email/billing-email.publisher';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import {
  DNS_ACTIVE_DOMAIN_CHECK_MS,
  DNS_DOMAIN_CHECK_BATCH,
  DNS_DOMAIN_EXPIRY_NOTICE_DAYS,
  DNS_MANAGER_CHECK_INTERVAL_MS,
  DNS_RECORD_CLEANUP_MAX_ATTEMPTS,
} from '../constants/dns-manager.constants';
import { dnsPendingDomainDays } from '../constants/dns-manager.settings';
import { DnsRecordCleanupsRepository } from '../repositories/dns-record-cleanups.repository';

import { DnsManagerService } from './dns-manager.service';
import { DnsOwnDomainsService } from './dns-own-domains.service';

const DAY_MS = 24 * 60 * 60_000;

/**
 * Background check of customer domains (one tenant per run): notices the delegation without anyone asking, and removes
 * domains customers added but never delegated and use on no service, a week after telling them.
 */
@Injectable()
export class DnsDomainChecksService {
  private readonly logger = new Logger(DnsDomainChecksService.name);

  constructor(
    private readonly zonesRepository: DnsZonesRepository,
    private readonly grantsRepository: DnsZoneGrantsRepository,
    private readonly zonesService: DnsZonesService,
    private readonly ownDomains: DnsOwnDomainsService,
    private readonly notifications: BillingNotificationPublisher,
    private readonly emails: BillingEmailPublisher,
    private readonly recordCleanups: DnsRecordCleanupsRepository,
    private readonly dnsManager: DnsManagerService,
    private readonly accounts: CustomerDnsAccountsService,
  ) {}

  async runTenant(now = new Date()): Promise<void> {
    await this.retryRecordCleanups(now);
    await this.refreshDue(now);
    await this.expireUnused(now);
  }

  /** Records of ended services: removed late, or (after the last attempt) left in place and reported to the customer. */
  private async retryRecordCleanups(now: Date): Promise<void> {
    const left = new Map<string, { zone: DnsZoneEntity; names: string[] }>();

    for (const entry of await this.recordCleanups.findDue(now, DNS_DOMAIN_CHECK_BATCH)) {
      if (!entry.zone) continue;

      try {
        await this.dnsManager.deleteUnchangedRecord(entry.zone, entry);
      } catch (error) {
        this.logger.warn(`Deleting the record ${entry.name} failed again: ${(error as Error).message}`);

        if (entry.attempts + 1 < DNS_RECORD_CLEANUP_MAX_ATTEMPTS) {
          await this.recordCleanups.postpone(entry, now);
          continue;
        }

        const known = left.get(entry.zoneId) ?? { zone: entry.zone, names: [] };

        known.names.push(`${entry.name} (${entry.recordType})`);
        left.set(entry.zoneId, known);
      }

      await this.recordCleanups.delete(entry.id);
    }

    for (const { zone, names } of left.values()) {
      const records = names.join(', ');

      this.notifications.publishDnsZone('dns_zone.records_left', zone, { records });

      if (!zone.ownerUserId) continue;

      try {
        await this.emails.publishDnsRecordsLeft(zone.ownerUserId, { domain: zone.name, records });
      } catch (error) {
        this.logger.warn(`Sending the dns_zone.records_left email failed: ${(error as Error).message}`);
      }
    }
  }

  private async refreshDue(now: Date): Promise<void> {
    const zones = await this.zonesRepository.findDueForCheck({
      // Half an interval of slack, so that a run that starts a little early does not skip a domain.
      pendingBefore: new Date(now.getTime() - DNS_MANAGER_CHECK_INTERVAL_MS / 2),
      activeBefore: new Date(now.getTime() - DNS_ACTIVE_DOMAIN_CHECK_MS),
      limit: DNS_DOMAIN_CHECK_BATCH,
    });

    for (const zone of zones) {
      try {
        await this.zonesService.refreshFromProvider(zone, { quiet: true });
      } catch (error) {
        this.logger.warn(`Checking the domain ${zone.name} failed: ${(error as Error).message}`);
        await this.zonesRepository.markChecked(zone.id, now);
      }
    }
  }

  private async expireUnused(now: Date): Promise<void> {
    const days = dnsPendingDomainDays();

    if (days === 0) return;

    const noticeAfter = Math.max(0, days - DNS_DOMAIN_EXPIRY_NOTICE_DAYS) * DAY_MS;
    const zones = await this.zonesRepository.findUnusedNeverActivated({
      announceBefore: new Date(now.getTime() - noticeAfter),
      removeBefore: new Date(now.getTime() - days * DAY_MS),
      warnedBefore: new Date(now.getTime() - DNS_DOMAIN_EXPIRY_NOTICE_DAYS * DAY_MS),
      limit: DNS_DOMAIN_CHECK_BATCH,
    });

    for (const zone of zones) {
      try {
        if (!zone.expiryWarnedAt) {
          await this.announce(zone, days, now);
        } else if (this.removalAt(zone, days).getTime() <= now.getTime()) {
          await this.expire(zone);
        }
      } catch (error) {
        this.logger.warn(`Expiring the domain ${zone.name} failed: ${(error as Error).message}`);
        await this.zonesRepository.markChecked(zone.id, now);
      }
    }
  }

  private async announce(zone: DnsZoneEntity, days: number, now: Date): Promise<void> {
    await this.zonesRepository.setExpiryWarnedAt(zone.id, now);
    const removalAt = this.removalAt({ createdAt: zone.createdAt, expiryWarnedAt: now }, days);

    this.notifications.publishDnsZone('dns_zone.expiring', zone, { removalAt: removalAt.toISOString() });
    await this.email('dns_zone.expiring', zone, removalAt);
  }

  private async expire(zone: DnsZoneEntity): Promise<void> {
    // The last look before deleting: it may have been delegated or assigned since the list was read.
    const current = await this.lastLook(zone);

    if (current.status === 'active' || (await this.grantsRepository.findByZoneId(zone.id)).length > 0) return;

    await this.ownDomains.remove(current);
    this.notifications.publishDnsZone('dns_zone.expired', current);
    await this.email('dns_zone.expired', current, null);
  }

  /**
   * The current state of a domain. An own account that refuses its credentials does not keep a never delegated name
   * blocked for everybody else: the domain is only disconnected. When the provider is down, it is tried again later.
   */
  private async lastLook(zone: DnsZoneEntity): Promise<DnsZoneEntity> {
    try {
      return await this.zonesService.refreshFromProvider(zone, { quiet: true });
    } catch (error) {
      if (!(await this.isRefusedByAccount(zone, error))) throw error;

      return await this.zonesRepository.findByIdOrThrow(zone.id);
    }
  }

  private async isRefusedByAccount(zone: DnsZoneEntity, error: unknown): Promise<boolean> {
    if (!zone.customerDnsAccountId) return false;

    if (error instanceof BadRequestException) return true;

    const account = (await this.accounts.summaries([zone.customerDnsAccountId])).get(zone.customerDnsAccountId);

    return account?.status === CustomerCloudAccountStatus.INVALID;
  }

  /** The full time since it was added, and never less than the notice period after the announcement. */
  private removalAt(zone: Pick<DnsZoneEntity, 'createdAt' | 'expiryWarnedAt'>, days: number): Date {
    return new Date(
      Math.max(
        new Date(zone.createdAt).getTime() + days * DAY_MS,
        new Date(zone.expiryWarnedAt ?? 0).getTime() + DNS_DOMAIN_EXPIRY_NOTICE_DAYS * DAY_MS,
      ),
    );
  }

  private async email(
    type: 'dns_zone.expiring' | 'dns_zone.expired',
    zone: DnsZoneEntity,
    removalAt: Date | null,
  ): Promise<void> {
    if (!zone.ownerUserId) return;

    try {
      await this.emails.publishDomainExpiry(type, zone.ownerUserId, {
        domain: zone.name,
        removalAt,
        inOwnAccount: Boolean(zone.customerDnsAccountId),
      });
    } catch (error) {
      this.logger.warn(`Sending the ${type} email failed: ${(error as Error).message}`);
    }
  }
}
