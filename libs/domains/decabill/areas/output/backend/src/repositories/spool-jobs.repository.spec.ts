import { SpoolJobKind } from '@decabill/output-api';
import { DataSource } from 'typeorm';

import { SpoolJobOutputEntity } from '../entities/spool-job-output.entity';
import { SpoolJobEntity } from '../entities/spool-job.entity';

import { SpoolJobsRepository } from './spool-jobs.repository';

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
      visibility: {
        kinds: [SpoolJobKind.INVENTORY_LABELS, SpoolJobKind.INVENTORY_MOVEMENT, SpoolJobKind.OFFER_DOCUMENT],
        sendDocumentTypes: ['offer'],
        ownScopeDocumentTypes: ['offer', 'dunning_notice'],
        letters: false,
      },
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
    await repository().list({
      limit: 25,
      offset: 0,
      visibility: { kinds: [], sendDocumentTypes: [], ownScopeDocumentTypes: ['offer'], letters: false },
    });

    expect(captured?.sql).toContain('(1 = 0)');
    expect(captured?.sql).not.toContain('"job"."kind" IN');
  });

  it('shows every document without a permission of its own to those who may send invoices', async () => {
    const visibility = {
      kinds: [],
      sendDocumentTypes: ['invoice'],
      ownScopeDocumentTypes: ['offer', 'dunning_notice'],
      letters: true,
    };

    await repository().list({ limit: 25, offset: 0, visibility });

    expect(captured?.sql).toMatch(/"document_type" IS NULL OR "job"\."document_type" NOT IN \(\$\d+, \$\d+\)/);
    expect(captured?.sql).not.toContain('COALESCE');
    expect(captured?.parameters).toEqual(['default', 'document.send', 'offer', 'dunning_notice']);
  });
});
