import { DocumentEventType } from '@decabill/documents-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DocumentEventEntity } from '../entities/document-event.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentEventsRepository } from './document-events.repository';

describe('DocumentEventsRepository', () => {
  let database: RecordedDatabase;
  let repository: DocumentEventsRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentEventsRepository(database.dataSource.getRepository(DocumentEventEntity));
  });

  it('appends to the log and cuts what the client sent', async () => {
    await inTenant(() =>
      repository.append({
        documentId: 'd1',
        type: DocumentEventType.VIEWED,
        ipAddress: '1'.repeat(80),
        userAgent: 'x'.repeat(600),
      }),
    );

    const { parameters = [] } = database.queries.find(({ sql }) => sql.startsWith('INSERT')) ?? {};

    expect(parameters).toEqual(
      expect.arrayContaining(['tenant-1', 'd1', DocumentEventType.VIEWED, '1'.repeat(64), 'x'.repeat(512)]),
    );
  });

  it('writes in the transaction of the caller', async () => {
    await inTenant(() =>
      database.dataSource.transaction(
        async (manager) => await repository.append({ documentId: 'd1', type: DocumentEventType.SENT }, manager),
      ),
    );

    expect(new Set(database.queries.map(({ connection }) => connection)).size).toBe(1);
  });

  it('lists the log from the start', async () => {
    await expect(inTenant(() => repository.listForDocument('d1'))).resolves.toEqual([]);
    expect(database.queries[0].sql).toMatch(/"created_at" ASC$/);
    expect(database.queries[0].parameters).toEqual(['tenant-1', 'd1']);
  });
});
