import {
  ADDON_MODULES,
  type AddonModulesApi,
  DNS_RECORD_TTL_AUTO,
  DNS_SUBDOMAIN_FORBIDDEN_RECORD_TYPES,
  type DnsProviderRecord,
  type DnsRecordType,
  isDnsRecordType,
  isValidDnsTtl,
  isWithinRoot,
  normalizeDnsRecordContent,
  resolveRecordName,
  toDnsHttpException,
  toRelativeRecordName,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { DNS_RECORD_OWNED_BY_MODULE_CODE } from '../constants/dns-manager.constants';
import type { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';
import { DnsOwnedRecordsRepository } from '../repositories/dns-owned-records.repository';
import { DnsRecordCleanupsRepository } from '../repositories/dns-record-cleanups.repository';
import type { DnsRecordInput, DnsRecordScope, DnsRecordView } from '../types/dns-records.types';

import { DnsEventsService } from './dns-events.service';

/**
 * Record management inside a scope. Names are normalized and confined to the scope root; stored records are read again
 * from the provider and checked before update / delete; records of other add-ons are read-only.
 */
@Injectable()
export class DnsRecordsService {
  constructor(
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    private readonly events: DnsEventsService,
    private readonly ownedRecords: DnsOwnedRecordsRepository,
    private readonly recordCleanups: DnsRecordCleanupsRepository,
  ) {}

  async list(scope: DnsRecordScope): Promise<DnsRecordView[]> {
    const owned = new Map((await this.ownedRecords.listByZone(scope.zone.id)).map((row) => [row.recordId, row]));

    return (await this.readAll(scope)).map((record) => this.toView(record, scope, owned.get(record.id)));
  }

  async create(scope: DnsRecordScope, input: DnsRecordInput): Promise<DnsRecordView> {
    const normalized = this.normalize(scope, input);

    await this.assertQuota(scope);
    let created: DnsProviderRecord;

    try {
      created = await scope.provider.createRecord(scope.zone.providerZoneRef, normalized);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    this.publish('dns_zone.record.created', scope, created);

    return this.toView(created, scope);
  }

  async update(scope: DnsRecordScope, recordId: string, input: DnsRecordInput): Promise<DnsRecordView> {
    await this.requireManageable(scope, recordId);
    const normalized = this.normalize(scope, input);
    let updated: DnsProviderRecord;

    try {
      updated = await scope.provider.updateRecord(scope.zone.providerZoneRef, recordId, normalized);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    // Left over from an ended service and waiting for its removal: whoever changes it wants to keep it.
    await this.recordCleanups.deleteByRecord(scope.zone.id, recordId);
    this.publish('dns_zone.record.updated', scope, updated);

    return this.toView(updated, scope);
  }

  async delete(scope: DnsRecordScope, recordId: string): Promise<void> {
    const record = await this.requireManageable(scope, recordId);

    try {
      await scope.provider.deleteRecord(scope.zone.providerZoneRef, record.id);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    this.publish('dns_zone.record.deleted', scope, record);
  }

  /** Record limit of a zone or subdomain (admins are not bound by it). */
  async assertQuota(scope: DnsRecordScope): Promise<void> {
    // The quota protects the operator's provider account.
    if (scope.asAdmin || scope.zone.customerDnsAccountId) return;

    const existing = await this.readAll(scope);

    if (existing.filter((record) => !this.isProtected(record, scope)).length >= scope.recordQuota) {
      throw new BadRequestException(`The record limit of ${scope.recordQuota} is reached`);
    }
  }

  async readAll(scope: DnsRecordScope): Promise<DnsProviderRecord[]> {
    try {
      const records = await scope.provider.listRecords(
        scope.zone.providerZoneRef,
        scope.scope === 'zone' ? {} : { withinName: scope.root },
      );

      return records
        .filter((record) => isWithinRoot(record.name, scope.root))
        .sort((a, b) => a.name.localeCompare(b.name) || a.type.localeCompare(b.type));
    } catch (error) {
      throw toDnsHttpException(error);
    }
  }

  /** Name of the add-on that a record belongs to. */
  ownerOf(module: string): { module: string; label: string } {
    return { module, label: this.addonModules.get(module)?.displayName ?? module };
  }

  normalize(
    scope: DnsRecordScope,
    input: DnsRecordInput,
  ): { type: DnsRecordType; name: string; content: string; ttl: number; priority?: number; proxied?: boolean } {
    const type = typeof input.type === 'string' ? input.type.trim().toUpperCase() : '';

    if (!isDnsRecordType(type) || !this.isTypeManageable(type, scope)) {
      throw new BadRequestException(`Record type ${type || '(empty)'} is not allowed here`);
    }

    const name = resolveRecordName(input.name, scope.root);

    if (!name) {
      throw new BadRequestException(`The record name must be within ${scope.root}`);
    }

    if (type === 'NS' && name === scope.zone.name) {
      throw new BadRequestException('The nameservers of the zone apex are managed by the platform');
    }

    const content = normalizeDnsRecordContent(type, input.content, input.priority);

    if ('error' in content) {
      throw new BadRequestException(content.error);
    }

    const ttl = input.ttl ?? DNS_RECORD_TTL_AUTO;

    if (!isValidDnsTtl(ttl)) {
      throw new BadRequestException('The TTL must be 1 (automatic) or between 60 and 86400 seconds');
    }

    const proxiable = type === 'A' || type === 'AAAA' || type === 'CNAME';
    const proxied = input.proxied === true && proxiable && scope.provider.getCapabilities().proxied;

    return {
      type,
      name,
      content: content.content,
      ttl,
      ...(content.priority !== undefined ? { priority: content.priority } : {}),
      ...(proxiable ? { proxied } : {}),
    };
  }

  toView(record: DnsProviderRecord, scope: DnsRecordScope, owned?: DnsOwnedRecordEntity): DnsRecordView {
    return {
      id: record.id,
      type: record.type,
      name: record.name,
      relativeName: toRelativeRecordName(record.name, scope.root),
      content: record.content,
      ttl: record.ttl,
      priority: record.priority ?? null,
      proxied: record.proxied ?? null,
      protected: this.isProtected(record, scope) || !this.isTypeManageable(record.type, scope),
      owner: owned ? this.ownerOf(owned.ownerModule) : null,
    };
  }

  publish(
    type: 'dns_zone.record.created' | 'dns_zone.record.updated' | 'dns_zone.record.deleted',
    scope: DnsRecordScope,
    record: DnsProviderRecord,
  ): void {
    this.events.publishRecord(type, {
      subscriptionId: scope.subscriptionId,
      grantId: scope.grantId,
      zoneId: scope.zone.id,
      recordId: record.id,
      recordType: record.type,
      name: record.name,
      actor: scope.asAdmin ? 'admin' : 'customer',
    });
  }

  /** Re-reads a record from the provider and checks it belongs to the grant and may be changed. */
  private async requireManageable(scope: DnsRecordScope, recordId: string): Promise<DnsProviderRecord> {
    let record: DnsProviderRecord | null;

    try {
      record = await scope.provider.getRecord(scope.zone.providerZoneRef, recordId);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    if (!record || !isWithinRoot(record.name, scope.root)) {
      throw new NotFoundException(`DNS record ${recordId} not found`);
    }

    if (this.isProtected(record, scope) || !this.isTypeManageable(record.type, scope)) {
      throw new ForbiddenException('This record is managed by the platform');
    }

    const owned = await this.ownedRecords.findByZoneAndRecord(scope.zone.id, record.id);

    if (owned) {
      const owner = this.ownerOf(owned.ownerModule);

      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        code: DNS_RECORD_OWNED_BY_MODULE_CODE,
        message: `Managed by ${owner.label}`,
        owner,
      });
    }

    return record;
  }

  private isProtected(record: DnsProviderRecord, scope: DnsRecordScope): boolean {
    return record.name === scope.zone.name && (record.type === 'NS' || record.type === 'SOA');
  }

  private isTypeManageable(type: string, scope: DnsRecordScope): boolean {
    if (!isDnsRecordType(type) || !scope.provider.getCapabilities().recordTypes.includes(type)) {
      return false;
    }

    return !(scope.scope === 'subdomain' && DNS_SUBDOMAIN_FORBIDDEN_RECORD_TYPES.includes(type));
  }
}
