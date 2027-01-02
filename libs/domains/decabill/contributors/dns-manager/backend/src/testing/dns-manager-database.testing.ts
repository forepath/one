import { HOST_TABLES } from '@forepath/decabill/backend/util-contributor-host';
import { Column, DataSource, Entity, type EntityTarget, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

import { DnsLabelHoldEntity } from '../entities/dns-label-hold.entity';
import { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';
import { DnsRecordCleanupEntity } from '../entities/dns-record-cleanup.entity';

/** A table of the host. The add-on only knows its name, so its class does not matter. */
function hostTable(name: string, columns: Record<string, string> = {}): EntityTarget<object> & (new () => object) {
  const table = class {};

  Entity(name)(table);
  PrimaryColumn({ type: 'uuid' })(table.prototype, 'id');

  for (const [property, column] of Object.entries({ tenantId: 'tenant_id', ...columns })) {
    Column({ type: 'varchar', name: column })(table.prototype, property);
  }

  return table;
}

/** The tables of the add-on next to those of the host that it refers to. There is no server, only the SQL is built. */
export async function createDnsTestDatabase(): Promise<DataSource> {
  const zones = hostTable(HOST_TABLES.dnsZones, { name: 'name' });
  const grants = hostTable(HOST_TABLES.dnsZoneGrants, { label: 'label' });

  ManyToOne(() => zones)(grants.prototype, 'zone');
  JoinColumn({ name: 'zone_id' })(grants.prototype, 'zone');
  const database = new DataSource({
    type: 'postgres',
    entities: [
      DnsLabelHoldEntity,
      DnsOwnedRecordEntity,
      DnsRecordCleanupEntity,
      hostTable(HOST_TABLES.customerProfiles, { userId: 'user_id' }),
      hostTable(HOST_TABLES.subscriptions, { userId: 'user_id' }),
      zones,
      grants,
    ],
  });

  await (database as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();

  return database;
}
