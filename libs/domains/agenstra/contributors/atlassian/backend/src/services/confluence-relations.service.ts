import {
  type ContextImportConfigRecord,
  ExternalImportMarkerType,
  IMPORT_MARKERS,
  type ImportMarkersApi,
  KNOWLEDGE_TREE,
  type KnowledgeTreeApi,
  KnowledgeRelationSourceType,
  KnowledgeRelationTargetType,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { ConfluencePage } from '../types/atlassian-items.types';
import { confluencePageBodyHtml, isConfluencePageTypeAncestor } from '../utils/atlassian-format-to-markdown.utils';
import {
  confluenceTrimmedImportChain,
  extractConfluenceInternalPageIdsFromHtml,
} from '../utils/confluence-import-structure.utils';

/** Relations between imported pages. */
@Injectable()
export class ConfluenceRelationsService {
  constructor(
    @Inject(KNOWLEDGE_TREE) private readonly knowledgeTree: KnowledgeTreeApi,
    @Inject(IMPORT_MARKERS) private readonly markers: ImportMarkersApi,
  ) {}

  /** Links to other imported pages become relations. */
  async linkReferencedPages(
    config: ContextImportConfigRecord,
    pages: ConfluencePage[],
    confluenceIdToLocalPageId: ReadonlyMap<string, string>,
  ): Promise<void> {
    for (const page of pages) {
      const sourceLocal = confluenceIdToLocalPageId.get(page.id);

      if (!sourceLocal) {
        continue;
      }

      const html = confluencePageBodyHtml(page);

      for (const targetConfluenceId of extractConfluenceInternalPageIdsFromHtml(html)) {
        const targetLocal = await this.findLocalPageId(config, targetConfluenceId, confluenceIdToLocalPageId);

        if (!targetLocal) {
          continue;
        }

        await this.createMissingRelation(config, sourceLocal, targetLocal);
      }
    }
  }

  /**
   * Confluence hierarchy (page under page, or page under folder under page) becomes PAGE→PAGE relations
   * instead of knowledge folders.
   */
  async linkParentPages(
    config: ContextImportConfigRecord,
    pages: readonly ConfluencePage[],
    confluenceIdToLocalPageId: ReadonlyMap<string, string>,
  ): Promise<void> {
    const batchSize = pages.length;
    const rootPageId = config.confluenceRootPageId ?? null;

    for (const page of pages) {
      const childLocal = confluenceIdToLocalPageId.get(page.id);

      if (!childLocal) {
        continue;
      }

      const chain = confluenceTrimmedImportChain(page, batchSize, rootPageId);
      let nearestPageAncestorId: string | null = null;

      for (let i = chain.length - 1; i >= 0; i--) {
        const a = chain[i];

        if (!a?.id || !isConfluencePageTypeAncestor(a)) {
          continue;
        }

        nearestPageAncestorId = a.id;
        break;
      }

      if (!nearestPageAncestorId || nearestPageAncestorId === page.id) {
        continue;
      }

      const parentLocal = await this.findLocalPageId(config, nearestPageAncestorId, confluenceIdToLocalPageId);

      if (!parentLocal) {
        continue;
      }

      await this.createMissingRelation(config, parentLocal, childLocal);
    }
  }

  private async findLocalPageId(
    config: ContextImportConfigRecord,
    confluencePageId: string,
    confluenceIdToLocalPageId: ReadonlyMap<string, string>,
  ): Promise<string | null> {
    const fromBatch = confluenceIdToLocalPageId.get(confluencePageId);

    if (fromBatch) {
      return fromBatch;
    }

    const m = await this.markers.findMarker(config.id, ExternalImportMarkerType.CONFLUENCE_PAGE, confluencePageId);

    return m?.localKnowledgeNodeId ?? null;
  }

  private async createMissingRelation(
    config: ContextImportConfigRecord,
    sourceLocalId: string,
    targetLocalId: string,
  ): Promise<void> {
    if (sourceLocalId === targetLocalId) {
      return;
    }

    const existing = await this.knowledgeTree.importListRelations(
      config.clientId,
      KnowledgeRelationSourceType.PAGE,
      sourceLocalId,
    );

    if (existing.some((r) => r.targetType === KnowledgeRelationTargetType.PAGE && r.targetNodeId === targetLocalId)) {
      return;
    }

    await this.knowledgeTree.importCreateRelation({
      clientId: config.clientId,
      sourceType: KnowledgeRelationSourceType.PAGE,
      sourceId: sourceLocalId,
      targetType: KnowledgeRelationTargetType.PAGE,
      targetNodeId: targetLocalId,
    });
  }
}
