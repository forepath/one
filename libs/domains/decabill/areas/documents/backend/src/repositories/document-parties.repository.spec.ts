import { DocumentPartyAction } from '@decabill/documents-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DocumentPartyEntity } from '../entities/document-party.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentPartiesRepository } from './document-parties.repository';

describe('DocumentPartiesRepository', () => {
  let database: RecordedDatabase;
  let repository: DocumentPartiesRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentPartiesRepository(database.dataSource.getRepository(DocumentPartyEntity));
  });

  it('lists people who get a copy last', async () => {
    database.answer(
      'billing_document_parties',
      database.rowsOf(DocumentPartyEntity, 'DocumentPartyEntity', [
        { id: 'copy', action: DocumentPartyAction.CC },
        { id: 'signer', action: DocumentPartyAction.SIGN },
      ]),
    );

    const parties = await inTenant(() => repository.listForDocument('d1'));

    expect(parties.map(({ id }) => id)).toEqual(['signer', 'copy']);
    expect(database.queries[0].sql).toMatch(/ORDER BY .*"signing_order" ASC, .*"created_at" ASC$/);
  });

  it('asks nothing without documents', async () => {
    await expect(inTenant(() => repository.listForDocuments([]))).resolves.toEqual([]);
    expect(database.queries).toEqual([]);
    await inTenant(() => repository.listForDocuments(['d1', 'd2']));
    expect(database.queries[0].parameters).toEqual(['d1', 'd2', 'tenant-1']);
  });

  it('replaces the parties of a draft in one transaction', async () => {
    await inTenant(() =>
      database.dataSource.transaction(async (manager) => {
        await repository.replaceForDraft('d1', [{ name: 'Ada', tenantId: 'other' }], manager);
      }),
    );

    expect(database.queries.map(({ sql }) => sql.split(' ')[0])).toEqual(['START', 'DELETE', 'INSERT', 'COMMIT']);
    expect(database.queries[2].parameters).toEqual(expect.arrayContaining(['tenant-1', 'd1', 'Ada']));
  });

  it('changes a party of the tenant, and fails for an unknown one', async () => {
    await inTenant(() => repository.create({ documentId: 'd1', name: 'Ada' }));
    await inTenant(() => repository.update('p1', { name: 'Grace' }));

    expect(database.queries.find(({ sql }) => sql.startsWith('UPDATE'))?.parameters).toEqual([
      'Grace',
      'p1',
      'tenant-1',
    ]);
    await expect(inTenant(() => repository.getById('d1', 'p2'))).rejects.toThrow('Party with ID p2 not found');
  });
});
