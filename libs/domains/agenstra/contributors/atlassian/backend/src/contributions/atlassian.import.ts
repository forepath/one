import {
  ATLASSIAN_CONNECTIONS,
  type AtlassianConnectionRecord,
  type AtlassianConnectionsApi,
  type ContextImportConfigRecord,
  type ExternalContextImportProvider,
  type ExternalContextImportRunContext,
  type ExternalContextImportRunResult,
  ExternalImportKind,
} from '@forepath/agenstra/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { AtlassianAuthClient } from '../clients/atlassian-auth.client';
import { ATLASSIAN_KEY } from '../constants/atlassian.constants';
import { ATLASSIAN_SETTINGS } from '../constants/atlassian.settings';
import { ConfluenceImportService } from '../services/confluence-import.service';
import { JiraImportService } from '../services/jira-import.service';
import { safeErrorMessage } from '../utils/atlassian-errors.utils';
import { atlassianFetchJson } from '../utils/atlassian-rest.utils';

/** Imports issues of Jira and pages of Confluence. */
@Injectable()
export class AtlassianImport implements ExternalContextImportProvider {
  private readonly logger = new Logger(AtlassianImport.name);

  constructor(
    @Inject(ATLASSIAN_CONNECTIONS) private readonly connections: AtlassianConnectionsApi,
    @Inject(ATLASSIAN_SETTINGS.token) private readonly settings: SettingsOf<typeof ATLASSIAN_SETTINGS>,
    private readonly auth: AtlassianAuthClient,
    private readonly jira: JiraImportService,
    private readonly confluence: ConfluenceImportService,
  ) {}

  getType(): string {
    return ATLASSIAN_KEY;
  }

  /**
   * Verifies credentials against Jira (`/rest/api/3/myself`) and, when Jira is not reachable with them (e.g. a
   * Confluence-only service account), against Confluence (`/rest/api/space?limit=1`). Messages never contain
   * credentials or upstream response bodies.
   */
  async testConnection(connectionId: string): Promise<{ ok: boolean; message?: string }> {
    try {
      const row = await this.connections.findEntity(connectionId);

      if (!row) {
        return { ok: false, message: 'Connection not found' };
      }

      const ctx = await this.auth.resolve(row);
      const headers = { Authorization: ctx.authorizationHeader };
      const jira = await atlassianFetchJson(`${ctx.jiraApiBase}/rest/api/3/myself`, { method: 'GET', headers });

      if (jira.ok) {
        return { ok: true };
      }

      const confluence = await atlassianFetchJson(`${ctx.confluenceApiBase}/rest/api/space?limit=1`, {
        method: 'GET',
        headers,
      });

      if (confluence.ok) {
        return { ok: true, message: `Confluence reachable; Jira HTTP ${jira.status}` };
      }

      return { ok: false, message: `Jira HTTP ${jira.status}, Confluence HTTP ${confluence.status}` };
    } catch (e: unknown) {
      return { ok: false, message: safeErrorMessage(e) };
    }
  }

  async runImport(ctx: ExternalContextImportRunContext): Promise<ExternalContextImportRunResult> {
    if (this.settings.importDisabled) {
      return { processedCount: 0, hasMore: false, errorMessage: 'Atlassian import disabled' };
    }

    const config = ctx.config;

    if (config.provider !== ATLASSIAN_KEY) {
      return { processedCount: 0, hasMore: false, errorMessage: 'Wrong provider' };
    }

    const connection = await this.connections.findEntity(config.atlassianConnectionId);

    if (!connection) {
      return { processedCount: 0, hasMore: false, errorMessage: 'Atlassian connection missing' };
    }

    try {
      if (config.importKind === ExternalImportKind.JIRA) {
        return await this.importJira(config, connection);
      }

      if (config.importKind === ExternalImportKind.CONFLUENCE) {
        return await this.importConfluence(config, connection, ctx.itemBudget);
      }

      return { processedCount: 0, hasMore: false, errorMessage: 'Unknown import kind' };
    } catch (e: unknown) {
      const msg = safeErrorMessage(e);

      this.logger.warn(`Atlassian import failed for config ${config.id}: ${msg}`);

      return { processedCount: 0, hasMore: false, errorMessage: msg };
    }
  }

  forgetConnection(connectionId: string): void {
    this.auth.invalidate(connectionId);
  }

  private async importJira(
    config: ContextImportConfigRecord,
    connection: AtlassianConnectionRecord,
  ): Promise<ExternalContextImportRunResult> {
    const jql = config.jql?.trim() ?? '';

    if (!jql) {
      return { processedCount: 0, hasMore: false, errorMessage: 'JQL is required for Jira import' };
    }

    return await this.jira.importIssues(config, jql, await this.auth.resolve(connection));
  }

  private async importConfluence(
    config: ContextImportConfigRecord,
    connection: AtlassianConnectionRecord,
    itemBudget: number,
  ): Promise<ExternalContextImportRunResult> {
    const cql = config.cql?.trim() ?? '';

    if (!cql) {
      return { processedCount: 0, hasMore: false, errorMessage: 'CQL is required for Confluence import' };
    }

    return await this.confluence.importPages(config, cql, await this.auth.resolve(connection), itemBudget);
  }
}
