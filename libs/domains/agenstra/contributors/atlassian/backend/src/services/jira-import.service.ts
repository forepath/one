import {
  type ContextImportConfigRecord,
  type ExternalContextImportRunResult,
  ExternalImportMarkerType,
  IMPORT_MARKERS,
  type ImportMarkersApi,
  TICKETS,
  type TicketsApi,
  TicketStatus,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { JiraClient } from '../clients/jira.client';
import type { AtlassianRequestContext } from '../types/atlassian-auth.types';
import type { JiraIssue } from '../types/atlassian-items.types';
import { contentHashForImport } from '../utils/atlassian-rest.utils';
import { resolveJiraBoardIdForAgileApi } from '../utils/jira-import-jql.utils';
import { extractJiraDescription, mapJiraPriority } from '../utils/jira-issue.utils';

/** Issues of Jira become tickets, parents first. */
@Injectable()
export class JiraImportService {
  constructor(
    private readonly jira: JiraClient,
    @Inject(TICKETS) private readonly tickets: TicketsApi,
    @Inject(IMPORT_MARKERS) private readonly markers: ImportMarkersApi,
  ) {}

  async importIssues(
    config: ContextImportConfigRecord,
    jql: string,
    context: AtlassianRequestContext,
  ): Promise<ExternalContextImportRunResult> {
    const boardId = resolveJiraBoardIdForAgileApi(config.jiraBoardId);
    const found =
      boardId === null
        ? await this.jira.listIssues(context, jql)
        : await this.jira.listBoardIssues(context, boardId, jql);

    if ('errorMessage' in found) return { processedCount: 0, hasMore: false, errorMessage: found.errorMessage };

    const issues = found.items;
    let processed = 0;
    const keyToLocalId = new Map<string, string>();

    for (const iss of issues) {
      const m = await this.markers.findMarker(config.id, ExternalImportMarkerType.JIRA_ISSUE, iss.key);

      if (m?.localTicketId) {
        keyToLocalId.set(iss.key, m.localTicketId);
      }
    }

    const pending = [...issues];
    let rounds = 0;

    while (pending.length > 0 && rounds < issues.length * 4 + 8) {
      rounds++;
      let progressed = false;

      for (let i = 0; i < pending.length; ) {
        const issue = pending[i]!;
        const parentKey = issue.fields?.parent?.key;
        let parentId: string | null = config.agenstraParentTicketId ?? null;

        if (parentKey) {
          const mapped = keyToLocalId.get(parentKey);

          if (!mapped) {
            i++;

            continue;
          }

          parentId = mapped;
        }

        pending.splice(i, 1);
        progressed = true;
        const result = await this.importIssue(config, issue, parentId);

        if (result.count > 0) {
          processed += result.count;
        }

        if (result.ticketId) {
          keyToLocalId.set(issue.key, result.ticketId);
        }
      }

      if (!progressed) {
        break;
      }
    }

    return { processedCount: processed, hasMore: pending.length > 0 };
  }

  private async importIssue(
    config: ContextImportConfigRecord,
    issue: JiraIssue,
    parentId: string | null,
  ): Promise<{ count: number; ticketId?: string }> {
    const key = issue.key;
    const marker = await this.markers.findMarker(config.id, ExternalImportMarkerType.JIRA_ISSUE, key);

    if (marker && !marker.localTicketId) {
      return { count: 0 };
    }

    const title = (issue.fields?.summary ?? key).slice(0, 500);
    const content = extractJiraDescription(issue.fields?.description);
    const hash = contentHashForImport(title, content);
    const status = config.importTargetTicketStatus ?? TicketStatus.DRAFT;
    const priority = mapJiraPriority(issue.fields);

    if (marker?.contentHash === hash && marker.localTicketId) {
      return { count: 0, ticketId: marker.localTicketId };
    }

    const dto = await this.tickets.importUpsertTicket({
      clientId: config.clientId,
      parentId,
      title,
      content,
      priority,
      status,
      existingTicketId: marker?.localTicketId ?? null,
    });

    await this.markers.upsertMarkerFields(config.id, ExternalImportMarkerType.JIRA_ISSUE, key, {
      localTicketId: dto.id,
      localKnowledgeNodeId: null,
      contentHash: hash,
      lastImportedAt: new Date(),
    });

    return { count: 1, ticketId: dto.id };
  }
}
