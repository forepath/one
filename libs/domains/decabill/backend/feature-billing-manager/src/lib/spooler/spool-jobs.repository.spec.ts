import { DataSource } from 'typeorm';

import { SpoolJobOutputEntity } from './entities/spool-job-output.entity';
import { SpoolJobEntity } from './entities/spool-job.entity';
import { spoolJobVisibilityForScopes } from './spool-job-scopes.util';
import { SpoolJobsRepository } from './spool-jobs.repository';
import { SpoolJobKind } from './spooler.constants';

describe('SpoolJobsRepository visibility', () => {
  // Never connected: only builds the SQL.
  const dataSource = new DataSource({ type: 'postgres', entities: [SpoolJobEntity, SpoolJobOutputEntity] });
  let captured: { sql: string; parameters: unknown[] } | undefined;

  beforeAll(async () => {
    // Builds the metadata without connecting.
    await (dataSource as unknown as { buildMetadatas: () => Promise<void> }).buildMetadatas();
  });

  function repository(): SpoolJobsRepository {
    const jobs = dataSource.getRepository(SpoolJobEntity);

    jest.spyOn(jobs, 'createQueryBuilder').mockImplementation((alias?: string) => {
      const query = dataSource.createQueryBuilder(SpoolJobEntity, alias ?? 'job');

      jest.spyOn(query, 'getManyAndCount').mockImplementation(async () => {
        const [sql, parameters] = query.getQueryAndParameters();

        captured = { sql, parameters };

        return [[], 0];
      });

      return query;
    });

    return new SpoolJobsRepository(jobs, dataSource.getRepository(SpoolJobOutputEntity));
  }

  beforeEach(() => {
    captured = undefined;
  });

  it('lists every job of the tenant without a visibility (console sessions)', async () => {
    await repository().list({ limit: 25, offset: 0 });

    expect(captured?.sql).not.toContain('1 = 0');
    expect(captured?.sql).toContain('ORDER BY "job"."created_at" DESC');
  });

  it('limits tokens to the kinds and document sends of their scopes', async () => {
    await repository().list({
      limit: 25,
      offset: 0,
      visibility: spoolJobVisibilityForScopes(['spooler:admin', 'inventory:admin', 'offers:admin']),
    });

    expect(captured?.sql).toMatch(/"job"\."kind" IN \(\$\d+, \$\d+, \$\d+\)/);
    expect(captured?.sql).toMatch(/"job"\."document_type" IN \(\$\d+\)/);
    expect(captured?.sql).not.toContain('NOT IN');
    expect(captured?.sql).toContain(`COALESCE("job"."payload" ->> 'channel', '') <> 'letter'`);
    expect(captured?.parameters).toEqual([
      'default',
      SpoolJobKind.INVENTORY_LABELS,
      SpoolJobKind.INVENTORY_MOVEMENT,
      SpoolJobKind.OFFER_DOCUMENT,
      SpoolJobKind.DOCUMENT_SEND,
      'offer',
    ]);
  });

  it('matches no job for tokens without any domain scope', async () => {
    await repository().list({ limit: 25, offset: 0, visibility: spoolJobVisibilityForScopes(['spooler:admin']) });

    expect(captured?.sql).toContain('(1 = 0)');
    expect(captured?.sql).not.toContain('"job"."kind" IN');
  });
});

describe('spoolJobVisibilityForScopes', () => {
  it('maps scopes to visible kinds, send document types and letters', () => {
    expect(spoolJobVisibilityForScopes(['invoices:admin', 'letters:admin', 'datev:admin'])).toEqual({
      kinds: [SpoolJobKind.INVOICE_DOCUMENT, SpoolJobKind.DATEV_EXPORT_DOWNLOAD],
      sendDocumentTypes: ['invoice'],
      letters: true,
    });
    expect(spoolJobVisibilityForScopes(['dunning:admin'])).toEqual({
      kinds: [SpoolJobKind.DUNNING_NOTICE],
      sendDocumentTypes: ['dunning_notice'],
      letters: false,
    });
  });
});
