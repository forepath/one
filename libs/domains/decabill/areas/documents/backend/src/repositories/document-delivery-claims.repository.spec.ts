import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DocumentEntity } from '../entities/document.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentDeliveryClaimsRepository } from './document-delivery-claims.repository';

describe('DocumentDeliveryClaimsRepository', () => {
  let database: RecordedDatabase;
  let claims: DocumentDeliveryClaimsRepository;
  const at = new Date('2026-12-20T10:00:00.000Z');
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);

  beforeEach(async () => {
    database = await createRecordedDatabase();
    claims = new DocumentDeliveryClaimsRepository(database.dataSource.getRepository(DocumentEntity));
  });

  it('gives a signed document to one delivery only', async () => {
    database.answer('UPDATE', 1);

    await expect(inTenant(() => claims.claim('d1', at, 'email'))).resolves.toBe(true);
    await expect(inTenant(() => claims.claim('d1', at, 'letter'))).resolves.toBe(false);

    expect(database.queries[0].sql).toContain('"delivered_at" IS NULL');
    expect(database.queries[0].parameters).toEqual([at, 'email', 'd1', 'tenant-1', 'completed']);
  });

  it('only takes back its own claim', async () => {
    database.answer('UPDATE', 1);

    await expect(inTenant(() => claims.release('d1', at))).resolves.toBe(true);
    await expect(inTenant(() => claims.release('d1', at))).resolves.toBe(false);
    expect(database.queries[0].parameters).toEqual([null, null, 'd1', 'tenant-1', at]);
  });

  it('only finds documents of the tenant', async () => {
    await expect(inTenant(() => claims.findById('d1'))).resolves.toBeNull();
    expect(database.queries[0].parameters).toEqual(['d1', 'tenant-1']);
  });
});
