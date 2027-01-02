import {
  type ContextImportConfigRecord,
  type ExternalContextImportRunResult,
  ExternalImportMarkerType,
  IMPORT_MARKERS,
  type ImportMarkersApi,
  KNOWLEDGE_TREE,
  type KnowledgeTreeApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { ConfluenceClient } from '../clients/confluence.client';
import type { AtlassianRequestContext } from '../types/atlassian-auth.types';
import type { ConfluencePage } from '../types/atlassian-items.types';
import { confluencePageBodyHtml } from '../utils/atlassian-format-to-markdown.utils';
import { contentHashForImport } from '../utils/atlassian-rest.utils';
import { buildConfluenceImportSearchCql } from '../utils/confluence-import-cql.utils';
import { confluenceStorageHtmlToMarkdown } from '../utils/confluence-storage-html-to-markdown.utils';

import { ConfluenceRelationsService } from './confluence-relations.service';

/** Pages of Confluence become knowledge pages in one folder. Their hierarchy and links become relations. */
@Injectable()
export class ConfluenceImportService {
  constructor(
    private readonly confluence: ConfluenceClient,
    private readonly relations: ConfluenceRelationsService,
    @Inject(KNOWLEDGE_TREE) private readonly knowledgeTree: KnowledgeTreeApi,
    @Inject(IMPORT_MARKERS) private readonly markers: ImportMarkersApi,
  ) {}

  async importPages(
    config: ContextImportConfigRecord,
    cqlRaw: string,
    context: AtlassianRequestContext,
    itemBudget: number,
  ): Promise<ExternalContextImportRunResult> {
    const cql = buildConfluenceImportSearchCql(cqlRaw, config.confluenceSpaceKey, config.confluenceRootPageId);
    const budget = Math.max(1, itemBudget);
    const found = await this.confluence.listPages(context, cql, budget);

    if ('errorMessage' in found) return { processedCount: 0, hasMore: false, errorMessage: found.errorMessage };

    let processed = 0;
    const importRootFolderId = config.agenstraParentFolderId ?? null;
    const passesConfluenceRootFilter = (page: ConfluencePage): boolean => {
      if (!config.confluenceRootPageId) {
        return true;
      }

      if (page.id === config.confluenceRootPageId) {
        return true;
      }

      return page.ancestors?.some((a) => a.id === config.confluenceRootPageId) ?? false;
    };
    const filteredForTree = found.items.filter(passesConfluenceRootFilter);
    const flatParentFolderId = importRootFolderId;
    let stoppedByBudget = false;
    let relationWalkEnd = filteredForTree.length;

    for (let i = 0; i < filteredForTree.length; i++) {
      const page = filteredForTree[i]!;

      if (processed >= budget) {
        stoppedByBudget = true;
        relationWalkEnd = i;
        break;
      }

      const externalId = page.id;
      const marker = await this.markers.findMarker(config.id, ExternalImportMarkerType.CONFLUENCE_PAGE, externalId);

      if (marker && !marker.localKnowledgeNodeId) {
        continue;
      }

      const title = (page.title ?? 'Untitled').slice(0, 500);
      const html = confluencePageBodyHtml(page);
      const content = confluenceStorageHtmlToMarkdown(html);
      const hash = contentHashForImport(title, content);

      if (marker?.contentHash === hash && marker.localKnowledgeNodeId) {
        continue;
      }

      const node = await this.knowledgeTree.importUpsertKnowledgePage({
        clientId: config.clientId,
        parentFolderId: flatParentFolderId,
        title,
        content,
        existingNodeId: marker?.localKnowledgeNodeId ?? null,
      });

      await this.markers.upsertMarkerFields(config.id, ExternalImportMarkerType.CONFLUENCE_PAGE, externalId, {
        localTicketId: null,
        localKnowledgeNodeId: node.id,
        contentHash: hash,
        lastImportedAt: new Date(),
      });

      processed++;
    }

    const pagesForThisRunRelations = filteredForTree.slice(0, relationWalkEnd);
    const confluenceIdToLocalPageId = new Map<string, string>();

    for (const p of filteredForTree) {
      const m = await this.markers.findMarker(config.id, ExternalImportMarkerType.CONFLUENCE_PAGE, p.id);

      if (m?.localKnowledgeNodeId) {
        confluenceIdToLocalPageId.set(p.id, m.localKnowledgeNodeId);
      }
    }

    await this.relations.linkReferencedPages(config, pagesForThisRunRelations, confluenceIdToLocalPageId);
    await this.relations.linkParentPages(config, pagesForThisRunRelations, confluenceIdToLocalPageId);

    return { processedCount: processed, hasMore: found.truncated || stoppedByBudget };
  }
}
