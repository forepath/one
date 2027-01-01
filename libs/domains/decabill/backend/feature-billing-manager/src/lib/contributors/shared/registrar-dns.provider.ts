import { createHash } from 'node:crypto';

import type { DnsRecordType } from '../../dns/constants/dns.constants';
import {
  DnsProviderError,
  type DnsAccountCheck,
  type DnsAccountProvider,
  type DnsProviderAccounts,
  type DnsProviderCapabilities,
  type DnsProviderRecord,
  type DnsProviderRecordFilter,
  type DnsProviderRecordInput,
  type DnsProviderZone,
} from '../../dns/providers/dns-provider.interface';
import {
  buildStrictProviderDefaults,
  getProviderEnvDefaultFields,
  getProvisioningCredentials,
  hasCompleteProviderCredentials,
  type ProvisioningCredentials,
} from '../../utils/provider-env-defaults.utils';

import { RegistrarQueue } from './domain-registrar.http';
import { RegistrarError } from './domain-registrar.types';

const ZONE_NAME_PATTERN = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/** A record without an id of its own, as registrars list them. */
export type RegistrarDnsRecord = Omit<DnsProviderRecord, 'id'>;

/** The DNS part of a registrar API, which addresses zones by their name. */
export interface RegistrarDnsApi {
  /** Null when the zone does not exist in the account. */
  getZone(name: string, credentials: ProvisioningCredentials): Promise<DnsProviderZone | null>;
  listZoneNames(credentials: ProvisioningCredentials): Promise<string[]>;
  createZone(name: string, credentials: ProvisioningCredentials): Promise<DnsProviderZone>;
  deleteZone(name: string, credentials: ProvisioningCredentials): Promise<void>;
  listRecords(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDnsRecord[]>;
}

/** Registrars that only store a zone as a whole. */
export interface RegistrarZoneFileApi extends RegistrarDnsApi {
  replaceRecords(name: string, records: RegistrarDnsRecord[], credentials: ProvisioningCredentials): Promise<void>;
}

/**
 * DNS at a registrar. Zones are addressed by name, which is their reference too. Subclasses only translate; bound to an
 * account of a customer it uses exactly those credentials.
 */
export abstract class RegistrarDnsProvider<TApi extends RegistrarDnsApi = RegistrarDnsApi>
  implements DnsAccountProvider
{
  protected constructor(
    protected readonly providerId: string,
    private readonly displayName: string,
    private readonly recordTypes: readonly DnsRecordType[],
    protected readonly api: TApi,
    private readonly account: Readonly<Record<string, string>> | null,
  ) {}

  protected abstract withAccount(account: Readonly<Record<string, string>>): DnsAccountProvider;

  get accounts(): DnsProviderAccounts {
    return {
      fields: getProviderEnvDefaultFields(this.providerId),
      bind: (credentials) => this.withAccount(credentials),
    };
  }

  getType(): string {
    return this.providerId;
  }

  getDisplayName(): string {
    return this.displayName;
  }

  getCapabilities(): DnsProviderCapabilities {
    return { recordTypes: this.recordTypes, zoneCreation: true, proxied: false };
  }

  isConfigured(): boolean {
    return hasCompleteProviderCredentials(this.providerId, this.defaults());
  }

  isValidZoneRef(ref: string): boolean {
    return typeof ref === 'string' && ZONE_NAME_PATTERN.test(ref);
  }

  async getZone(ref: string): Promise<DnsProviderZone | null> {
    this.assertZone(ref);

    return await this.guard(() => this.api.getZone(ref, this.credentials()));
  }

  async findZoneByName(name: string): Promise<DnsProviderZone | null> {
    return await this.getZone(name.toLowerCase());
  }

  async createZone(name: string): Promise<DnsProviderZone> {
    this.assertZone(name);

    return await this.guard(() => this.api.createZone(name, this.credentials()));
  }

  async deleteZone(ref: string): Promise<void> {
    this.assertZone(ref);
    await this.guard(() => this.api.deleteZone(ref, this.credentials()));
  }

  async listZones(): Promise<DnsProviderZone[]> {
    return await this.guard(async () =>
      (await this.api.listZoneNames(this.credentials()))
        .filter((name) => this.isValidZoneRef(name))
        .map((name): DnsProviderZone => ({ ref: name, name, status: 'active', nameservers: [] })),
    );
  }

  async verifyCredentials(): Promise<DnsAccountCheck> {
    if (!this.isConfigured()) return 'missing';

    try {
      await this.api.listZoneNames(this.credentials());

      return 'valid';
    } catch (error) {
      return error instanceof RegistrarError && error.outcome === 'refused' ? 'rejected' : 'unreachable';
    }
  }

  async listRecords(ref: string, filter?: DnsProviderRecordFilter): Promise<DnsProviderRecord[]> {
    this.assertZone(ref);
    const records = await this.guard(() => this.load(ref));

    return records.filter(
      (record) =>
        (!filter?.name || record.name === filter.name) &&
        (!filter?.type || record.type === filter.type) &&
        (!filter?.withinName || record.name === filter.withinName || record.name.endsWith(`.${filter.withinName}`)),
    );
  }

  async getRecord(ref: string, recordId: string): Promise<DnsProviderRecord | null> {
    return (await this.listRecords(ref)).find((record) => record.id === recordId) ?? null;
  }

  abstract createRecord(ref: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord>;
  abstract updateRecord(ref: string, recordId: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord>;
  abstract deleteRecord(ref: string, recordId: string): Promise<void>;

  /** Records with ids that stay the same as long as the record does. */
  protected async load(ref: string): Promise<DnsProviderRecord[]> {
    return withIds(await this.api.listRecords(ref, this.credentials()));
  }

  protected credentials(): ProvisioningCredentials {
    return getProvisioningCredentials(this.providerId, this.defaults());
  }

  protected assertZone(ref: string): void {
    if (!this.isValidZoneRef(ref)) throw new DnsProviderError(`Invalid ${this.displayName} zone`, false, 400);
  }

  protected async guard<T>(task: () => Promise<T>): Promise<T> {
    try {
      return await task();
    } catch (error) {
      if (!(error instanceof RegistrarError)) throw error;

      throw new DnsProviderError(
        error.message,
        error.outcome !== 'refused',
        error.code === 'not_found' ? 404 : error.code === 'rate_limited' ? 429 : undefined,
      );
    }
  }

  private defaults(): Record<string, string> | null {
    return this.account ? buildStrictProviderDefaults({ ...this.account }) : null;
  }
}

/** All zones of a process share one queue: two changes of one zone would overwrite each other. */
const zoneChanges = new RegistrarQueue();

/** For registrars that store a zone as a whole: every change reads it, changes one record and writes it back. */
export abstract class RegistrarZoneFileDnsProvider<
  TApi extends RegistrarZoneFileApi = RegistrarZoneFileApi,
> extends RegistrarDnsProvider<TApi> {
  async createRecord(ref: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord> {
    return await this.change(ref, (records) => {
      const record = toRecord(input);

      if (records.some((entry) => recordKey(entry) === recordKey(record))) {
        throw new DnsProviderError('The record exists already', false, 409);
      }

      records.push(record);

      return record;
    });
  }

  async updateRecord(ref: string, recordId: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord> {
    return await this.change(ref, (records, index) => {
      const position = index(recordId);
      const record = toRecord(input);

      records[position] = record;

      return record;
    });
  }

  async deleteRecord(ref: string, recordId: string): Promise<void> {
    await this.change(ref, (records, index) => records.splice(index(recordId), 1)[0]);
  }

  private async change(
    ref: string,
    apply: (records: RegistrarDnsRecord[], indexOf: (id: string) => number) => RegistrarDnsRecord,
  ): Promise<DnsProviderRecord> {
    this.assertZone(ref);

    return await zoneChanges.run(`${this.providerId}:${ref}`, () =>
      this.guard(async () => {
        const known = await this.load(ref);
        const records: RegistrarDnsRecord[] = known.map(({ id: _id, ...record }) => record);
        const result = apply(records, (id) => {
          const position = known.findIndex((record) => record.id === id);

          if (position < 0) throw new DnsProviderError('Record not found', false, 404);

          return position;
        });

        await this.api.replaceRecords(ref, records, this.credentials());

        return withIds([result])[0];
      }),
    );
  }
}

/** Absolute name to the part below the zone; empty for the zone itself. */
export function relativeName(name: string, zone: string): string {
  return name === zone ? '' : name.slice(0, -(zone.length + 1));
}

export function absoluteName(relative: string | null | undefined, zone: string): string {
  const name = (relative ?? '').trim().toLowerCase().replace(/\.$/, '');

  return !name || name === '@' ? zone : name === zone || name.endsWith(`.${zone}`) ? name : `${name}.${zone}`;
}

/** TXT values are stored without the quotes some interfaces want around them. */
export function unquoted(value: string): string {
  return value.length > 1 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
}

/** Host names without a trailing dot. */
export function hostName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
}

function toRecord(input: DnsProviderRecordInput): RegistrarDnsRecord {
  return {
    type: input.type,
    name: input.name,
    content: input.content,
    ttl: input.ttl,
    priority: input.priority ?? (input.type === 'MX' ? 10 : input.type === 'SRV' ? 0 : null),
    proxied: null,
  };
}

function recordKey(record: RegistrarDnsRecord): string {
  return [record.type, record.name, record.content, record.priority ?? ''].join('\n');
}

function withIds(records: (RegistrarDnsRecord & { id?: string })[]): DnsProviderRecord[] {
  return records.map((record) => ({
    ...record,
    id: record.id ?? createHash('sha256').update(recordKey(record)).digest('hex').slice(0, 32),
  }));
}
