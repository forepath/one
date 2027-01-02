import {
  type ContributorJobContext,
  CUSTOMER_DNS_ACCOUNTS,
  CustomerCloudAccountStatus,
  type CustomerDnsAccountsApi,
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  DNS_ZONES,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  type DnsZoneRecord,
  type DnsZonesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import type { ContributorJobHandler } from '@forepath/shared/backend/util-contributors';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';

import {
  DNS_ACTIVE_DOMAIN_CHECK_MS,
  DNS_DOMAIN_CHECK_BATCH,
  DNS_DOMAIN_EXPIRY_NOTICE_DAYS,
  DNS_MANAGER_CHECK_INTERVAL_MS,
  DNS_RECORD_CLEANUP_MAX_ATTEMPTS,
} from '../constants/dns-manager.constants';
import { DNS_MANAGER_SETTINGS } from '../constants/dns-manager.settings';
import { DnsRecordCleanupsRepository } from '../repositories/dns-record-cleanups.repository';
import { DnsEventsService } from '../services/dns-events.service';
import { DnsOwnDomainsService } from '../services/dns-own-domains.service';
import { DnsRecordCleanupService } from '../services/dns-record-cleanup.service';
import { removalDate } from '../utils/dns-domain-views.utils';

const DAY_MS = 24 * 60 * 60_000;
/** The emails have other texts for zones in accounts of customers, because nothing is deleted there. */
const ownAccount = (zone: DnsZoneRecord): { inOwnAccount?: true } =>
  zone.customerDnsAccountId ? { inOwnAccount: true } : {};

/**
 * Background check of customer domains (one tenant per run): notices the delegation without anyone asking, and removes
 * domains customers added but never delegated and use on no service, a week after telling them.
 */
@Injectable()
export class DnsDomainChecksJob implements ContributorJobHandler<ContributorJobContext> {
  private readonly logger = new Logger(DnsDomainChecksJob.name);

  constructor(
    @Inject(DNS_ZONES) private readonly zones: DnsZonesApi,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    private readonly ownDomains: DnsOwnDomainsService,
    private readonly events: DnsEventsService,
    private readonly recordCleanups: DnsRecordCleanupsRepository,
    private readonly cleanup: DnsRecordCleanupService,
    @Inject(CUSTOMER_DNS_ACCOUNTS) private readonly accounts: CustomerDnsAccountsApi,
    @Inject(DNS_MANAGER_SETTINGS.token) private readonly settings: SettingsOf<typeof DNS_MANAGER_SETTINGS>,
  ) {}

  async run({ now }: Pick<ContributorJobContext, 'now'>): Promise<void> {
    await this.retryRecordCleanups(now);
    await this.refreshDue(now);
    await this.expireUnused(now);
  }

  /** Records of ended services: removed late, or (after the last attempt) left in place and reported to the customer. */
  private async retryRecordCleanups(now: Date): Promise<void> {
    const left = new Map<string, { zone: DnsZoneRecord; names: string[] }>();

    for (const entry of await this.recordCleanups.listDue(now, DNS_DOMAIN_CHECK_BATCH)) {
      if (!entry.zone) continue;

      try {
        await this.cleanup.deleteUnchangedRecord(entry.zone, entry);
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

      this.events.publishZone('dns_zone.records_left', zone, { records }, { domain: zone.name, records });
    }
  }

  private async refreshDue(now: Date): Promise<void> {
    const zones = await this.zones.findDueForCheck({
      // Half an interval of slack, so that a run that starts a little early does not skip a domain.
      pendingBefore: new Date(now.getTime() - DNS_MANAGER_CHECK_INTERVAL_MS / 2),
      activeBefore: new Date(now.getTime() - DNS_ACTIVE_DOMAIN_CHECK_MS),
      limit: DNS_DOMAIN_CHECK_BATCH,
    });

    for (const zone of zones) {
      try {
        await this.hosting.refreshFromProvider(zone, { quiet: true });
      } catch (error) {
        this.logger.warn(`Checking the domain ${zone.name} failed: ${(error as Error).message}`);
        await this.zones.markChecked(zone.id, now);
      }
    }
  }

  private async expireUnused(now: Date): Promise<void> {
    const days = this.settings.pendingDomainDays;

    if (days === 0) return;

    const noticeAfter = Math.max(0, days - DNS_DOMAIN_EXPIRY_NOTICE_DAYS) * DAY_MS;
    const zones = await this.zones.findUnusedNeverActivated({
      announceBefore: new Date(now.getTime() - noticeAfter),
      removeBefore: new Date(now.getTime() - days * DAY_MS),
      warnedBefore: new Date(now.getTime() - DNS_DOMAIN_EXPIRY_NOTICE_DAYS * DAY_MS),
      limit: DNS_DOMAIN_CHECK_BATCH,
    });

    for (const zone of zones) {
      try {
        if (!zone.expiryWarnedAt) {
          await this.announce(zone, days, now);
        } else if (removalDate(zone.createdAt, zone.expiryWarnedAt, days).getTime() <= now.getTime()) {
          await this.expire(zone);
        }
      } catch (error) {
        this.logger.warn(`Expiring the domain ${zone.name} failed: ${(error as Error).message}`);
        await this.zones.markChecked(zone.id, now);
      }
    }
  }

  private async announce(zone: DnsZoneRecord, days: number, now: Date): Promise<void> {
    await this.zones.setExpiryWarnedAt(zone.id, now);
    const removalAt = removalDate(zone.createdAt, now, days);

    this.events.publishZone(
      'dns_zone.expiring',
      zone,
      { removalAt: removalAt.toISOString() },
      { domain: zone.name, removalAt, ...ownAccount(zone) },
    );
  }

  private async expire(zone: DnsZoneRecord): Promise<void> {
    // The last look before deleting: it may have been delegated or assigned since the list was read.
    const current = await this.lastLook(zone);

    if (current.status === 'active' || (await this.grants.findByZoneId(zone.id)).length > 0) return;

    await this.ownDomains.remove(current);
    this.events.publishZone('dns_zone.expired', current, {}, { domain: current.name, ...ownAccount(current) });
  }

  /**
   * The current state of a domain. An own account that refuses its credentials does not keep a never delegated name
   * blocked for everybody else: the domain is only disconnected. When the provider is down, it is tried again later.
   */
  private async lastLook(zone: DnsZoneRecord): Promise<DnsZoneRecord> {
    try {
      return await this.hosting.refreshFromProvider(zone, { quiet: true });
    } catch (error) {
      if (!(await this.isRefusedByAccount(zone, error))) throw error;

      return await this.zones.findByIdOrThrow(zone.id);
    }
  }

  private async isRefusedByAccount(zone: DnsZoneRecord, error: unknown): Promise<boolean> {
    if (!zone.customerDnsAccountId) return false;

    if (error instanceof BadRequestException) return true;

    const account = (await this.accounts.summaries([zone.customerDnsAccountId])).get(zone.customerDnsAccountId);

    return account?.status === CustomerCloudAccountStatus.INVALID;
  }
}
