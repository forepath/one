import { DocumentBlockType, type DocumentDefinition } from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Injectable } from '@nestjs/common';

import { DocumentBuildingBlocksRepository } from '../repositories/document-building-blocks.repository';
import type {
  BuildingBlockReference,
  LatestBuildingBlockVersion,
  ResolvedBuildingBlocks,
} from '../types/document-building-blocks.types';
import { mapBuildingBlockFields } from '../utils/document-tokens.utils';

/**
 * Reads the latest published building block versions (tenant scoped) for drafts and sending. Building blocks are
 * owned by the building block service; documents only read published versions (immutable).
 */
@Injectable()
export class DocumentBuildingBlockResolverService {
  constructor(private readonly repository: DocumentBuildingBlocksRepository) {}

  async latestVersions(blockIds: string[]): Promise<Map<string, LatestBuildingBlockVersion>> {
    const ids = [...new Set(blockIds)];
    const result = new Map<string, LatestBuildingBlockVersion>();

    if (!ids.length) return result;

    const rows = await this.repository.listVersionsOfBlocks(ids);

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
