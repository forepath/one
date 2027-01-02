import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DocumentFieldEntity } from '../entities/document-field.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentFieldsRepository } from './document-fields.repository';

describe('DocumentFieldsRepository', () => {
  let database: RecordedDatabase;
  let repository: DocumentFieldsRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentFieldsRepository(database.dataSource.getRepository(DocumentFieldEntity));
  });

  it('replaces all fields of a document in one transaction', async () => {
    await inTenant(() =>
      database.dataSource.transaction(async (manager) => {
        await repository.createMany('d1', [{ fieldKey: 'sig', roleKey: 'client' }], manager);
        await expect(repository.createMany('d2', [], manager)).resolves.toEqual([]);
      }),
    );

    const texts = database.queries.map(({ sql }) => sql.split(' ')[0]);

    expect(texts).toEqual(['START', 'DELETE', 'INSERT', 'DELETE', 'COMMIT']);
    expect(database.queries[1].parameters).toEqual(['d1', 'tenant-1']);
    expect(new Set(database.queries.map(({ connection }) => connection)).size).toBe(1);
  });

  it('lists the fields of a document of the tenant', async () => {
    await expect(inTenant(() => repository.listForDocument('d1'))).resolves.toEqual([]);
    expect(database.queries[0].parameters).toEqual(['d1', 'tenant-1']);
  });
});
