import { DataSource, type EntityTarget, type ObjectLiteral, type QueryRunner } from 'typeorm';

import { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import { DocumentEventEntity } from '../entities/document-event.entity';
import { DocumentFieldEntity } from '../entities/document-field.entity';
import { DocumentLinkEntity } from '../entities/document-link.entity';
import { DocumentNumberSequenceEntity } from '../entities/document-number-sequence.entity';
import { DocumentPartyEntity } from '../entities/document-party.entity';
import { DocumentSignatureEntity } from '../entities/document-signature.entity';
import { DocumentTemplateVersionEntity } from '../entities/document-template-version.entity';
import { DocumentTemplateEntity } from '../entities/document-template.entity';
import { DocumentEntity } from '../entities/document.entity';
import { ExternalSignerEntity } from '../entities/external-signer.entity';

const ENTITIES = [
  DocumentBuildingBlockEntity,
  DocumentBuildingBlockVersionEntity,
  DocumentEntity,
  DocumentEventEntity,
  DocumentFieldEntity,
  DocumentLinkEntity,
  DocumentNumberSequenceEntity,
  DocumentPartyEntity,
  DocumentSignatureEntity,
  DocumentTemplateEntity,
  DocumentTemplateVersionEntity,
  ExternalSignerEntity,
];

export interface RecordedQuery {
  /** Without the list of columns that are read. */
  sql: string;
  parameters: unknown[];
  /** Queries of one transaction have the same number. */
  connection: number;
}

export interface RecordedDatabase {
  dataSource: DataSource;
  queries: RecordedQuery[];
  /** Answers the next query whose text contains `part`. */
  answer(part: string, result: unknown): void;
  /** Rows as the database returns them for an entity, whatever name the query gives the table. */
  rowsOf<T extends ObjectLiteral>(
    entity: EntityTarget<T>,
    alias: string,
    rows: Partial<T>[],
  ): Record<string, unknown>[];
}

const shorten = (sql: string): string =>
  sql
    .replace(/\s+/g, ' ')
    .replace(/^(SELECT )(?!COUNT|DISTINCT)[^()]*?( FROM )/, '$1...$2')
    .replace(/ RETURNING .*$/, ' RETURNING ...')
    .trim();

/** The real SQL of the repositories with answers that the spec gives. There is no server. */
export async function createRecordedDatabase(): Promise<RecordedDatabase> {
  const dataSource = new DataSource({ type: 'postgres', entities: ENTITIES as never });

  await (dataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();

  const queries: RecordedQuery[] = [];
  const answers: { part: string; result: unknown }[] = [];
  const createRunner = dataSource.createQueryRunner.bind(dataSource);
  let connections = 0;

  dataSource.createQueryRunner = ((mode) => {
    const runner = createRunner(mode);
    const connection = ++connections;

    (runner as { query: unknown }).query = async (sql: string, parameters: unknown[] = [], structured = false) => {
      queries.push({ sql: shorten(sql), parameters, connection });

      const position = answers.findIndex(({ part }) => sql.includes(part));
      const result = position < 0 ? [] : answers.splice(position, 1)[0].result;

      if (result instanceof Error) throw result;

      if (!structured) return result;

      return Array.isArray(result)
        ? { raw: result, records: result, affected: result.length }
        : { raw: [], records: [], affected: result };
    };

    return runner;
  }) as (mode?: 'master' | 'slave') => QueryRunner;

  return {
    dataSource,
    queries,
    answer: (part, result) => void answers.push({ part, result }),
    rowsOf: (entity, alias, rows) => {
      const { columns } = dataSource.getMetadata(entity);

      return rows.map((row) =>
        Object.fromEntries(
          columns.map((column) => [
            `${alias}_${column.databaseName}`,
            row[column.propertyName as keyof typeof row] ?? null,
          ]),
        ),
      );
    },
  };
}
