import { DocumentEventType } from '@decabill/documents-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { CLEARED_PARTY_ACCESS } from '../constants/party-access.constants';
import { DocumentEventEntity } from '../entities/document-event.entity';
import { DocumentPartyEntity } from '../entities/document-party.entity';
import { DocumentEntity } from '../entities/document.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentEventsRepository } from './document-events.repository';
import { DocumentPartySigningRepository } from './document-party-signing.repository';

describe('DocumentPartySigningRepository', () => {
  let database: RecordedDatabase;
  let repository: DocumentPartySigningRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);
  const answerDocument = (): void =>
    database.answer('"billing_documents"', database.rowsOf(DocumentEntity, 'DocumentEntity', [{ id: 'd1' }]));
  const answerParty = (party: Partial<DocumentPartyEntity>): void =>
    database.answer(
      '"billing_document_parties"',
      database.rowsOf(DocumentPartyEntity, 'DocumentPartyEntity', [{ id: 'p1', ...party }]),
    );

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentPartySigningRepository(
      database.dataSource,
      new DocumentEventsRepository(database.dataSource.getRepository(DocumentEventEntity)),
    );
  });

  it('locks the document and the party in one transaction, and writes the event in it', async () => {
    answerDocument();
    answerParty({ name: 'Ada' });

    await inTenant(() =>
      repository.inDocumentTransaction('d1', async (tx) => {
        expect(tx.document.id).toBe('d1');
        await expect(tx.lockParty('p1')).resolves.toMatchObject({ name: 'Ada' });
        await tx.listParties();
        await tx.listFields();
        await tx.saveFields([]);
        await tx.insertSignature({ partyId: 'p1' });
        await tx.appendEvent({ documentId: 'd1', type: DocumentEventType.SIGNED, partyId: 'p1' });
        await tx.clearAccess();
      }),
    );

    const texts = database.queries.map(({ sql }) => sql);

    expect(new Set(database.queries.map(({ connection }) => connection)).size).toBe(1);
    expect(texts.at(0)).toBe('START TRANSACTION');
    expect(texts.at(-1)).toBe('COMMIT');
    expect(texts.filter((sql) => sql.endsWith('FOR UPDATE')).map((sql) => /FROM "(\w+)"/.exec(sql)?.[1])).toEqual([
      'billing_documents',
      'billing_document_parties',
    ]);
    expect(texts.filter((sql) => sql.startsWith('INSERT')).map((sql) => /INTO "(\w+)"/.exec(sql)?.[1])).toEqual([
      'billing_document_signatures',
      'billing_document_events',
    ]);
  });

  it('does nothing for a document of another tenant', async () => {
    const work = jest.fn();

    await expect(inTenant(() => repository.inDocumentTransaction('d1', work))).resolves.toBeNull();
    expect(work).not.toHaveBeenCalled();
  });

  it('takes everything back when a step fails', async () => {
    answerDocument();

    await expect(
      inTenant(() => repository.inDocumentTransaction('d1', async () => Promise.reject(new Error('no key')))),
    ).rejects.toThrow('no key');
    expect(database.queries.at(-1)?.sql).toBe('ROLLBACK');
  });

  it('counts wrong codes under a lock and drops the code at the limit', async () => {
    answerParty({ otpFailedAttempts: 3 });
    await expect(inTenant(() => repository.registerFailedCodeAttempt('p1', 5))).resolves.toBe(4);

    const first = database.queries.find(({ sql }) => sql.startsWith('UPDATE'));

    expect(database.queries.some(({ sql }) => sql.endsWith('FOR UPDATE'))).toBe(true);
    expect(first?.sql).not.toContain('otp_code');

    database.queries.length = 0;
    answerParty({ otpFailedAttempts: 4 });
    await expect(inTenant(() => repository.registerFailedCodeAttempt('p1', 5))).resolves.toBe(5);
    expect(database.queries.find(({ sql }) => sql.startsWith('UPDATE'))?.sql).toContain('"otp_code" = $2');

    await expect(inTenant(() => repository.registerFailedCodeAttempt('gone', 5))).resolves.toBe(5);
  });

  it('closes every way in when a document ends', async () => {
    await inTenant(() => repository.clearAccess('d1'));
    await inTenant(() => repository.clearPartyAccess('p1'));

    const updates = database.queries.filter(({ sql }) => sql.startsWith('UPDATE'));

    expect(Object.keys(CLEARED_PARTY_ACCESS)).toHaveLength(8);
    expect(updates.map(({ parameters }) => parameters.slice(8))).toEqual([
      ['d1', 'tenant-1'],
      ['p1', 'tenant-1'],
    ]);
  });

  it('looks up links by hash within the tenant', async () => {
    await expect(inTenant(() => repository.findPartyByTokenHash('hash'))).resolves.toBeNull();
    await expect(inTenant(() => repository.findDocument('d1'))).resolves.toBeNull();
    await expect(inTenant(() => repository.findParty('d1', 'p1'))).resolves.toBeNull();
    await expect(inTenant(() => repository.listParties('d1'))).resolves.toEqual([]);
    await expect(inTenant(() => repository.listFields('d1'))).resolves.toEqual([]);

    expect(database.queries.every(({ parameters }) => parameters.includes('tenant-1'))).toBe(true);
    expect(database.queries[0].parameters).toContain('hash');
  });

  it('finds documents that are due or expired', async () => {
    const now = new Date('2026-12-20T10:00:00.000Z');

    database.answer('next_reminder_at', [{ id: 'd1' }]);

    await expect(inTenant(() => repository.listDueReminderIds(now))).resolves.toEqual(['d1']);
    await expect(inTenant(() => repository.listExpiredIds(now))).resolves.toEqual([]);

    expect(database.queries.map(({ sql, parameters }) => ({ sql, parameters }))).toMatchInlineSnapshot(`
      [
        {
          "parameters": [
            "tenant-1",
            "in_progress",
            2026-12-20T10:00:00.000Z,
          ],
          "sql": "SELECT ... FROM "billing_documents" "document" WHERE "document"."tenant_id" = $1 AND "document"."status" = $2 AND "document"."next_reminder_at" IS NOT NULL AND "document"."next_reminder_at" <= $3 AND ("document"."expires_at" IS NULL OR "document"."expires_at" > $3) ORDER BY "document"."next_reminder_at" ASC LIMIT 500",
        },
        {
          "parameters": [
            "tenant-1",
            "in_progress",
            2026-12-20T10:00:00.000Z,
          ],
          "sql": "SELECT ... FROM "billing_documents" "DocumentEntity" WHERE (("DocumentEntity"."tenant_id" = $1) AND ("DocumentEntity"."status" = $2) AND ("DocumentEntity"."expires_at" <= $3)) ORDER BY "DocumentEntity"."expires_at" ASC LIMIT 500",
        },
      ]
    `);
  });
});
