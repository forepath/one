import {
  DOCUMENT_BUILDING_BLOCK_NUMBER_PREFIX,
  DOCUMENT_NUMBER_PREFIX,
  DOCUMENT_TEMPLATE_NUMBER_PREFIX,
} from '@decabill/documents-api';
import { resolveNumberScopeKey } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { DocumentNumberSequenceEntity } from '../entities/document-number-sequence.entity';

/** Numbers of documents (`DOC-2026-00001`), templates (`TPL-000001`) and building blocks (`BLK-000001`). */
@Injectable()
export class DocumentNumberSequencesRepository {
  constructor(
    @InjectRepository(DocumentNumberSequenceEntity)
    private readonly repository: Repository<DocumentNumberSequenceEntity>,
  ) {}

  async nextDocumentNumber(year: number, manager?: EntityManager): Promise<{ number: string; numberScope: string }> {
    const { value, scopeKey } = await this.next(DOCUMENT_NUMBER_PREFIX, year, manager);

    return { number: `${DOCUMENT_NUMBER_PREFIX}-${year}-${String(value).padStart(5, '0')}`, numberScope: scopeKey };
  }

  async nextTemplateNumber(manager?: EntityManager): Promise<{ number: string; numberScope: string }> {
    return await this.nextPlain(DOCUMENT_TEMPLATE_NUMBER_PREFIX, manager);
  }

  async nextBuildingBlockNumber(manager?: EntityManager): Promise<{ number: string; numberScope: string }> {
    return await this.nextPlain(DOCUMENT_BUILDING_BLOCK_NUMBER_PREFIX, manager);
  }

  private async nextPlain(prefix: string, manager?: EntityManager): Promise<{ number: string; numberScope: string }> {
    const { value, scopeKey } = await this.next(prefix, 0, manager);

    return { number: `${prefix}-${String(value).padStart(6, '0')}`, numberScope: scopeKey };
  }

  private async next(
    kind: string,
    year: number,
    manager?: EntityManager,
  ): Promise<{ value: number; scopeKey: string }> {
    const scopeKey = resolveNumberScopeKey();
    const run = async (em: EntityManager): Promise<{ value: number; scopeKey: string }> => {
      const rows = await em.query(
        `
          INSERT INTO billing_document_number_sequences (scope_key, kind, year, last_value)
          VALUES ($1, $2, $3, 1)
          ON CONFLICT (scope_key, kind, year)
          DO UPDATE SET last_value = billing_document_number_sequences.last_value + 1
          RETURNING last_value
        `,
        [scopeKey, kind, year],
      );
      const value = Number(rows?.[0]?.last_value);

      if (!Number.isFinite(value) || value < 1) {
        throw new Error(`Failed to allocate ${kind} number for scope ${scopeKey} year ${year}`);
      }

      return { value, scopeKey };
    };

    return manager ? await run(manager) : await this.repository.manager.transaction(run);
  }
}
