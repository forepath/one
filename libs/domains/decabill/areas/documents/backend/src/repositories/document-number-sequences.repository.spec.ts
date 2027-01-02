import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DocumentNumberSequenceEntity } from '../entities/document-number-sequence.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentNumberSequencesRepository } from './document-number-sequences.repository';

describe('DocumentNumberSequencesRepository', () => {
  let database: RecordedDatabase;
  let repository: DocumentNumberSequencesRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentNumberSequencesRepository(database.dataSource.getRepository(DocumentNumberSequenceEntity));
  });

  it('formats the next number of every kind', async () => {
    [7, 12, 3].forEach((last_value) => database.answer('billing_document_number_sequences', [{ last_value }]));

    const scope = expect.any(String);

    await expect(inTenant(() => repository.nextDocumentNumber(2026))).resolves.toEqual({
      number: 'DOC-2026-00007',
      numberScope: scope,
    });
    await expect(inTenant(() => repository.nextTemplateNumber())).resolves.toEqual({
      number: 'TPL-000012',
      numberScope: scope,
    });
    await expect(inTenant(() => repository.nextBuildingBlockNumber())).resolves.toEqual({
      number: 'BLK-000003',
      numberScope: scope,
    });
  });

  it('counts in the transaction of the caller', async () => {
    database.answer('billing_document_number_sequences', [{ last_value: 1 }]);

    await inTenant(() =>
      database.dataSource.transaction(async (manager) => await repository.nextDocumentNumber(2026, manager)),
    );

    expect(database.queries.map(({ connection }) => connection)).toEqual([1, 1, 1]);
  });

  it('fails without a number', async () => {
    await expect(inTenant(() => repository.nextDocumentNumber(2026))).rejects.toThrow('Failed to allocate DOC number');
    expect(database.queries.at(-1)?.sql).toBe('ROLLBACK');
  });
});
