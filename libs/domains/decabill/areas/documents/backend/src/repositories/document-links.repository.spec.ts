import { DocumentLinkType } from '@decabill/documents-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DocumentLinkEntity } from '../entities/document-link.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentLinksRepository } from './document-links.repository';

describe('DocumentLinksRepository', () => {
  let database: RecordedDatabase;
  let repository: DocumentLinksRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentLinksRepository(database.dataSource.getRepository(DocumentLinkEntity));
  });

  it('adds and removes links of the tenant', async () => {
    database.answer('DELETE', 1);

    await inTenant(() => repository.create({ documentId: 'd1', linkType: DocumentLinkType.OFFER, targetId: 'o1' }));
    await expect(inTenant(() => repository.delete('d1', 'l1'))).resolves.toBe(true);
    await expect(inTenant(() => repository.delete('d1', 'l1'))).resolves.toBe(false);

    const insert = database.queries.find(({ sql }) => sql.startsWith('INSERT'));
    const remove = database.queries.find(({ sql }) => sql.startsWith('DELETE'));

    expect(insert?.parameters).toEqual(expect.arrayContaining(['tenant-1', 'd1', 'offer', 'o1']));
    expect(remove?.parameters).toEqual(['l1', 'd1', 'tenant-1']);
  });

  it('counts links', async () => {
    database.answer('COUNT', [{ cnt: '1' }]);

    await expect(inTenant(() => repository.exists('d1', DocumentLinkType.OFFER, 'o1'))).resolves.toBe(true);
    await expect(inTenant(() => repository.countForDocument('d1'))).resolves.toBe(0);
  });

  it('counts the documents of a target once', async () => {
    database.answer('COUNT(DISTINCT', [{ total: '3' }]);

    await expect(inTenant(() => repository.countDocumentsOf(DocumentLinkType.CUSTOMER_PROFILE, 'p1'))).resolves.toBe(3);
    expect(database.queries[0].parameters).toEqual(['p1', 'tenant-1', 'customer_profile']);
    await expect(inTenant(() => repository.countDocumentsOf(DocumentLinkType.CUSTOMER_PROFILE, 'p1'))).resolves.toBe(0);
  });

  it('names every document of a target once', async () => {
    database.answer(
      'billing_document_links',
      database.rowsOf(DocumentLinkEntity, 'DocumentLinkEntity', [
        { id: 'l1', documentId: 'd2' },
        { id: 'l2', documentId: 'd1' },
        { id: 'l3', documentId: 'd2' },
      ]),
    );

    await expect(inTenant(() => repository.documentIdsForTarget(DocumentLinkType.OFFER, 'o1'))).resolves.toEqual([
      'd2',
      'd1',
    ]);
    expect(database.queries[0].sql).toMatch(/"created_at" DESC LIMIT 1000$/);
  });

  it('reads links of the tenant only', async () => {
    await expect(inTenant(() => repository.findOne('d1', 'l1'))).resolves.toBeNull();
    await expect(inTenant(() => repository.listForDocument('d1'))).resolves.toEqual([]);
    expect(database.queries.every(({ parameters }) => parameters.includes('tenant-1'))).toBe(true);
  });
});
