import { DocumentStatus } from '@decabill/documents-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import { DocumentFieldEntity } from '../entities/document-field.entity';
import { DocumentPartyEntity } from '../entities/document-party.entity';
import { DocumentSignatureEntity } from '../entities/document-signature.entity';
import { DocumentTemplateVersionEntity } from '../entities/document-template-version.entity';
import { DocumentTemplateEntity } from '../entities/document-template.entity';
import { DocumentEntity } from '../entities/document.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { DocumentCompletionRepository } from './document-completion.repository';

describe('DocumentCompletionRepository', () => {
  const key = { id: 'd1', tenantId: 'tenant-1' };
  let database: RecordedDatabase;
  let repository: DocumentCompletionRepository;

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new DocumentCompletionRepository(
      database.dataSource.getRepository(DocumentEntity),
      database.dataSource.getRepository(DocumentPartyEntity),
      database.dataSource.getRepository(DocumentFieldEntity),
      database.dataSource.getRepository(DocumentSignatureEntity),
      database.dataSource.getRepository(DocumentTemplateEntity),
      database.dataSource.getRepository(DocumentTemplateVersionEntity),
      database.dataSource.getRepository(DocumentBuildingBlockEntity),
    );
  });

  it('reads everything in the tenant of the document', async () => {
    await expect(repository.findDocument(key)).resolves.toBeNull();
    await expect(repository.listParties(key)).resolves.toEqual([]);
    await expect(repository.listFields(key)).resolves.toEqual([]);
    await expect(repository.listSignatures(key)).resolves.toEqual([]);
    await expect(repository.findTemplateVersion('v1', 'tenant-1')).resolves.toBeNull();
    await expect(repository.listBuildingBlocks(['b1'], 'tenant-1')).resolves.toEqual([]);

    expect(database.queries.every(({ parameters }) => parameters.includes('tenant-1'))).toBe(true);
  });

  it('gives the completion to one run only', async () => {
    database.answer('UPDATE', 0);
    database.answer('UPDATE', 1);

    await expect(repository.claim(key)).resolves.toBeInstanceOf(Date);

    const [started, unclaimed] = database.queries;

    expect(started.parameters).toContain(DocumentStatus.IN_PROGRESS);
    expect(unclaimed.sql).toContain('"completion_claimed_at" IS NULL');
    database.queries.length = 0;
    await expect(repository.claim(key)).resolves.toBeNull();
    expect(database.queries[2].sql).toContain('"completion_claimed_at" < $');
  });

  it('only finishes what it still holds', async () => {
    const claimedAt = new Date('2026-12-20T10:00:00.000Z');

    database.answer('UPDATE', 1);
    await expect(repository.finish(key, claimedAt, { finalSha256: 'f' })).resolves.toBe(true);
    await expect(repository.finish(key, claimedAt, { finalSha256: 'f' })).resolves.toBe(false);
    expect(database.queries[0].parameters).toEqual(
      expect.arrayContaining(['f', 'd1', 'tenant-1', DocumentStatus.COMPLETING, claimedAt]),
    );
  });

  it('finds completions that nobody works on', async () => {
    const now = new Date('2026-12-20T10:00:00.000Z');

    await expect(runWithTenantId('tenant-1', () => repository.listStuckIds(now))).resolves.toEqual([]);
    expect(database.queries[0].sql).toMatch(/"completion_claimed_at" IS NULL.* OR .*"completion_claimed_at" < /);
    expect(database.queries[0].sql).toMatch(/LIMIT 100$/);
  });
});
