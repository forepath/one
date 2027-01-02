import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DocumentSignatureEntity } from '../entities/document-signature.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentSignaturesRepository } from './document-signatures.repository';

describe('DocumentSignaturesRepository', () => {
  let database: RecordedDatabase;
  let repository: DocumentSignaturesRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentSignaturesRepository(database.dataSource.getRepository(DocumentSignatureEntity));
  });

  it('reads the evidence of the tenant in the order of signing', async () => {
    await expect(inTenant(() => repository.listForDocument('d1'))).resolves.toEqual([]);
    await expect(inTenant(() => repository.findByParty('p1'))).resolves.toBeNull();

    expect(database.queries[0].sql).toMatch(/"signed_at" ASC$/);
    expect(database.queries.map(({ parameters }) => parameters)).toEqual([
      ['tenant-1', 'd1'],
      ['tenant-1', 'p1'],
    ]);
  });
});
