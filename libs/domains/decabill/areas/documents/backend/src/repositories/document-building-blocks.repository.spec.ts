import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { NotFoundException } from '@nestjs/common';

import { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentBuildingBlocksRepository } from './document-building-blocks.repository';

describe('DocumentBuildingBlocksRepository', () => {
  let database: RecordedDatabase;
  let repository: DocumentBuildingBlocksRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentBuildingBlocksRepository(
      database.dataSource.getRepository(DocumentBuildingBlockEntity),
      database.dataSource.getRepository(DocumentBuildingBlockVersionEntity),
    );
  });

  it('lists without archived entries, newest change first', async () => {
    await expect(inTenant(() => repository.list({ limit: 10, offset: 20 }))).resolves.toEqual({ items: [], total: 0 });
    await inTenant(() => repository.list({ limit: 10, offset: 20, includeArchived: true, search: ' a_b ' }));

    const [open, all] = database.queries.filter(({ sql }) => sql.includes('ORDER BY'));

    expect(open.sql).toContain('"archived_at" IS NULL');
    expect(open.sql).toMatch(/ORDER BY .*updated_at.* DESC.* LIMIT 10 OFFSET 20$/);
    expect(all.sql).not.toContain('"archived_at" IS NULL');
    expect(all.parameters).toEqual(['tenant-1', '%a\\_b%']);
  });

  it('only finds entries of the tenant', async () => {
    await expect(inTenant(() => repository.findById('m1'))).resolves.toBeNull();
    await expect(inTenant(() => repository.getById('m1'))).rejects.toThrow('with ID m1 not found');
    await expect(inTenant(() => repository.listByIds([]))).resolves.toEqual([]);
    await inTenant(() => repository.listByIds(['m1', 'm1']));
    await inTenant(() => repository.findVersion('v1'));
    await inTenant(() => repository.findVersion('v1', 'm1'));
    await inTenant(() => repository.listVersionsByIds(['v1']));
    await expect(inTenant(() => repository.listVersionsByIds([]))).resolves.toEqual([]);
    await inTenant(() => repository.listVersions('m1'));

    expect(database.queries.map(({ parameters }) => parameters)).toEqual([
      ['m1', 'tenant-1'],
      ['m1', 'tenant-1'],
      ['m1', 'tenant-1'],
      ['v1', 'tenant-1'],
      ['v1', 'tenant-1', 'm1'],
      ['v1', 'tenant-1'],
      ['m1', 'tenant-1'],
    ]);
    expect(database.queries.at(-1)?.sql).toMatch(/"version" DESC$/);
  });

  it('publishes under a lock, in the transaction of the lock', async () => {
    database.answer(
      '"billing_document_building_blocks"',
      database.rowsOf(DocumentBuildingBlockEntity, 'DocumentBuildingBlockEntity', [{ id: 'm1', name: 'NDA' }]),
    );

    await inTenant(() =>
      repository.withLockedBlock('m1', async (entry, manager) => {
        expect(entry.name).toBe('NDA');
        await repository.createVersion({ blockId: 'm1', version: 1 } as never, manager);
      }),
    );

    const texts = database.queries.map(({ sql }) => sql);

    expect(texts[0]).toBe('START TRANSACTION');
    expect(texts[1]).toMatch(/FOR UPDATE$/);
    expect(texts[2]).toContain('INSERT INTO "billing_document_building_block_versions"');
    expect(texts[3]).toBe('COMMIT');
    expect(new Set(database.queries.map(({ connection }) => connection)).size).toBe(1);
    await expect(inTenant(() => repository.withLockedBlock('m2', jest.fn()))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('writes the tenant of the request into new entries', async () => {
    await inTenant(() => repository.create({ tenantId: 'other', name: 'NDA' }));

    const { parameters = [] } = database.queries.find(({ sql }) => sql.startsWith('INSERT')) ?? {};

    expect(parameters).toEqual(expect.arrayContaining(['tenant-1', 'NDA']));
    expect(parameters).not.toContain('other');
  });

  it('saves a changed entry', async () => {
    database.answer(
      '"billing_document_building_blocks"',
      database.rowsOf(DocumentBuildingBlockEntity, 'DocumentBuildingBlockEntity', [{ id: 'm1', name: 'NDA' }]),
    );

    const entry = await inTenant(() => repository.getById('m1'));

    database.answer(
      '"billing_document_building_blocks"',
      database.rowsOf(DocumentBuildingBlockEntity, 'DocumentBuildingBlockEntity', [{ id: 'm1', name: 'NDA' }]),
    );
    entry.name = 'Contract';
    await inTenant(() => repository.save(entry));

    expect(database.queries.find(({ sql }) => sql.startsWith('UPDATE'))?.parameters).toEqual(
      expect.arrayContaining(['Contract', 'm1']),
    );
  });

  it('reads the versions of several blocks at once, newest first', async () => {
    await inTenant(() => repository.listVersionsOfBlocks(['m1', 'm2']));

    expect(database.queries[0].parameters).toEqual(['m1', 'm2', 'tenant-1']);
    expect(database.queries[0].sql).toMatch(/ORDER BY .*version.* DESC$/);
  });
});
