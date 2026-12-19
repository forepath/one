import { getTenantIdOrDefault, type OutputLanguage } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { DocumentBlockType } from '../constants/document.constants';
import { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import type { DocumentBlock, DocumentDefinition } from '../utils/document-definition.types';
import { mapBuildingBlockFields } from '../utils/document-tokens.util';

export type BuildingBlockReference = Extract<DocumentBlock, { type: DocumentBlockType.BUILDING_BLOCK }>;

/** Latest published version of a building block. */
export interface LatestBuildingBlockVersion {
  versionId: string;
  version: number;
  blockId: string;
  /** Raw markdown per language (role placeholders not mapped). */
  markdown: Partial<Record<OutputLanguage, string>>;
}

/** Why a building block reference cannot be resolved in a language. */
export type BuildingBlockProblem = 'not_published' | 'missing_language';

/** Building blocks of a definition, resolved for one language (drafts follow the latest published version). */
export interface ResolvedBuildingBlocks {
  /** Mapped markdown per block instance id (undefined = not resolvable, see problems). */
  markdownFor(block: BuildingBlockReference): string | undefined;
  versionFor(block: BuildingBlockReference): LatestBuildingBlockVersion | undefined;
  problems: Array<{ blockId: string; buildingBlockId: string; problem: BuildingBlockProblem }>;
}

/**
 * Reads the latest published building block versions (tenant scoped) for drafts and sending. Building blocks are
 * owned by the building block service; documents only read published versions (immutable).
 */
@Injectable()
export class DocumentBuildingBlockResolver {
  constructor(
    @InjectRepository(DocumentBuildingBlockVersionEntity)
    private readonly versions: Repository<DocumentBuildingBlockVersionEntity>,
  ) {}

  async latestVersions(blockIds: string[]): Promise<Map<string, LatestBuildingBlockVersion>> {
    const ids = [...new Set(blockIds)];
    const result = new Map<string, LatestBuildingBlockVersion>();

    if (!ids.length) return result;

    const rows = await this.versions.find({
      where: { blockId: In(ids), tenantId: getTenantIdOrDefault() },
      order: { version: 'DESC' },
    });

    for (const row of rows) {
      if (!result.has(row.blockId)) {
        result.set(row.blockId, {
          versionId: row.id,
          version: row.version,
          blockId: row.blockId,
          markdown: row.content?.markdown ?? {},
        });
      }
    }

    return result;
  }

  async resolve(definition: DocumentDefinition, language: OutputLanguage): Promise<ResolvedBuildingBlocks> {
    const references = (definition?.blocks ?? []).filter(
      (block): block is BuildingBlockReference => block?.type === DocumentBlockType.BUILDING_BLOCK,
    );
    const latest = await this.latestVersions(
      references.map((block) => block.buildingBlockId).filter((id) => typeof id === 'string'),
    );
    const problems: ResolvedBuildingBlocks['problems'] = [];

    for (const block of references) {
      const version = latest.get(block.buildingBlockId);

      if (!version)
        problems.push({ blockId: block.id, buildingBlockId: block.buildingBlockId, problem: 'not_published' });
      else if (typeof version.markdown[language] !== 'string') {
        problems.push({ blockId: block.id, buildingBlockId: block.buildingBlockId, problem: 'missing_language' });
      }
    }

    return {
      problems,
      versionFor: (block) => latest.get(block.buildingBlockId),
      markdownFor: (block) => {
        const markdown = latest.get(block.buildingBlockId)?.markdown[language];

        return typeof markdown === 'string'
          ? mapBuildingBlockFields(markdown, block.roleMap ?? {}, block.id)
          : undefined;
      },
    };
  }
}
