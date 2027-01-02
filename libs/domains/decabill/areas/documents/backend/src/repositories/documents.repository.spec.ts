import { DocumentStatus } from '@decabill/documents-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { NotFoundException } from '@nestjs/common';

import { DocumentEntity } from '../entities/document.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentsRepository } from './documents.repository';

describe('DocumentsRepository', () => {
  let database: RecordedDatabase;
  let repository: DocumentsRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);
  const lastSql = (): string => database.queries.at(-1)?.sql ?? '';

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentsRepository(database.dataSource.getRepository(DocumentEntity));
  });

  it('only finds documents of the tenant', async () => {
    database.answer('billing_documents', database.rowsOf(DocumentEntity, 'DocumentEntity', [{ id: 'd1' }]));

    await expect(inTenant(() => repository.findById('d1'))).resolves.toMatchObject({ id: 'd1' });
    expect(database.queries[0].parameters).toEqual(expect.arrayContaining(['d1', 'tenant-1']));
    await expect(inTenant(() => repository.getById('d2'))).rejects.toThrow('Document with ID d2 not found');
  });

  it('locks a document in the transaction of the caller', async () => {
    await expect(
      inTenant(() =>
        database.dataSource.transaction(async (manager) => await repository.lockByIdOrThrow('d1', manager)),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    const [start, select, end] = database.queries;

    expect([start.sql, end.sql]).toEqual(['START TRANSACTION', 'ROLLBACK']);
    expect(select.sql).toMatch(/FOR UPDATE$/);
    expect(select.parameters).toEqual(['d1', 'tenant-1']);
    expect(new Set(database.queries.map(({ connection }) => connection)).size).toBe(1);
  });

  it('only deletes drafts', async () => {
    database.answer('DELETE', 1);

    await expect(inTenant(() => repository.deleteDraft('d1'))).resolves.toBe(true);
    await expect(inTenant(() => repository.deleteDraft('d1'))).resolves.toBe(false);
    expect(database.queries[0].parameters).toEqual(['d1', 'tenant-1', DocumentStatus.DRAFT]);
  });

  it('writes the tenant of the request into new documents', async () => {
    await inTenant(() => repository.create({ tenantId: 'other', title: 'NDA' }));

    const insert = database.queries.find(({ sql }) => sql.startsWith('INSERT'));

    expect(insert?.parameters).toEqual(expect.arrayContaining(['tenant-1', 'NDA']));
    expect(insert?.parameters).not.toContain('other');
  });

  it('reads the document again after a change', async () => {
    database.answer('UPDATE', 1);
    database.answer('SELECT', database.rowsOf(DocumentEntity, 'DocumentEntity', [{ id: 'd1', title: 'New' }]));

    await expect(inTenant(() => repository.update('d1', { title: 'New' }))).resolves.toMatchObject({ title: 'New' });
    expect(database.queries[0].parameters).toEqual(['New', 'd1', 'tenant-1']);
  });

  it('lists for administrators with filters, and nothing for an empty list of ids', async () => {
    await expect(inTenant(() => repository.listForAdmin({ limit: 10, offset: 0, ids: [] }))).resolves.toEqual({
      items: [],
      total: 0,
    });
    expect(database.queries).toEqual([]);

    await inTenant(() =>
      repository.listForAdmin({ limit: 10, offset: 5, ids: ['d1'], status: DocumentStatus.DRAFT, search: ' 50%_\\ ' }),
    );

    expect(lastSql()).toMatchInlineSnapshot(
      `"SELECT COUNT(1) AS "cnt" FROM "billing_documents" "document" WHERE "document"."tenant_id" = $1 AND "document"."id" IN ($2) AND "document"."status" = $3 AND ("document"."number" ILIKE $4 ESCAPE '\\' OR "document"."title" ILIKE $4 ESCAPE '\\')"`,
    );
    expect(database.queries.at(-1)?.parameters).toEqual(['tenant-1', 'd1', 'draft', '%50\\%\\_\\\\%']);
  });

  it('shows customers only what they take part in or what was shared', async () => {
    await inTenant(() => repository.listForCustomer('user-1', { limit: 10, offset: 0 }));

    expect(lastSql()).toMatchInlineSnapshot(
      `"SELECT ... FROM "billing_documents" "document" WHERE "document"."tenant_id" = $1 AND "document"."status" <> $2 AND (EXISTS ( SELECT 1 FROM billing_document_parties party WHERE party.document_id = document.id AND party.tenant_id = document.tenant_id AND party.user_id = $3 AND party.kind = $4 AND ( (party.action = $5 AND party.status NOT IN ($6, $7)) OR (party.action = $8 AND "document"."status" = $9) ) ) OR ("document"."shared_with_customer" = true AND "document"."customer_user_id" = $3)) ORDER BY "document"."sent_at" DESC NULLS LAST, "document"."id" DESC LIMIT 10 OFFSET 0"`,
    );
    expect(database.queries.at(-1)?.parameters).toMatchInlineSnapshot(`
      [
        "tenant-1",
        "draft",
        "user-1",
        "customer",
        "sign",
        "pending",
        "replaced",
        "cc",
        "completed",
      ]
    `);

    await expect(inTenant(() => repository.findVisibleToCustomer('user-1', 'd1'))).resolves.toBeNull();
    expect(database.queries.at(-1)?.parameters).toEqual(expect.arrayContaining(['user-1', 'd1', 'tenant-1']));
  });

  it('asks nothing without ids', async () => {
    await expect(inTenant(() => repository.listByIds([]))).resolves.toEqual([]);
    await inTenant(() => repository.listByIds(['d1', 'd2']));

    expect(database.queries).toHaveLength(1);
    expect(database.queries[0].parameters).toEqual(['d1', 'd2', 'tenant-1']);
  });

  it('does everything of a transaction on one connection', async () => {
    await inTenant(() => repository.inTransaction(async (manager) => await repository.findById('d1', manager)));

    expect(database.queries.map(({ sql }) => sql.split(' ')[0])).toEqual(['START', 'SELECT', 'COMMIT']);
    expect(new Set(database.queries.map(({ connection }) => connection)).size).toBe(1);
  });

  it('only knows the signed files of the tenant', async () => {
    await expect(inTenant(() => repository.hasFinalFile('a.pdf'))).resolves.toBe(false);
    expect(database.queries[0].parameters).toEqual(expect.arrayContaining(['a.pdf', 'tenant-1']));
    expect(database.queries[0].sql).toContain('final_storage_key');
  });

  it('finds the customers who see documents', async () => {
    const query = jest.spyOn(database.dataSource.getRepository(DocumentEntity), 'query').mockResolvedValue([
      { id: 'd1', userId: 'u1' },
      { id: 'd1', userId: 'u2' },
      { id: 'd2', userId: 'u1' },
    ]);

    await expect(inTenant(() => repository.listCustomersWhoSee([]))).resolves.toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
    await expect(inTenant(() => repository.listCustomersWhoSee(['d1', 'd2']))).resolves.toEqual(
      new Map([
        ['d1', ['u1', 'u2']],
        ['d2', ['u1']],
      ]),
    );
    expect(query.mock.calls[0][1]).toEqual([
      'tenant-1',
      ['d1', 'd2'],
      'draft',
      'customer',
      'sign',
      ['pending', 'replaced'],
      'cc',
      'completed',
    ]);
  });
});
