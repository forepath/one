import {
  type AtlassianConnectionRecord,
  type ContextImportConfigRecord,
  ExternalImportKind,
  TicketStatus,
} from '@forepath/agenstra/backend/util-contributor-host';

import { AtlassianAuthClient } from '../clients/atlassian-auth.client';
import { ConfluenceClient } from '../clients/confluence.client';
import { JiraClient } from '../clients/jira.client';
import { AtlassianImport } from '../contributions/atlassian.import';
import { ConfluenceImportService } from '../services/confluence-import.service';
import { ConfluenceRelationsService } from '../services/confluence-relations.service';
import { JiraImportService } from '../services/jira-import.service';
import type { AtlassianRequestContext } from '../types/atlassian-auth.types';

export const TOKEN_CONTEXT: AtlassianRequestContext = {
  authType: 'token',
  jiraApiBase: 'https://example.atlassian.net',
  confluenceApiBase: 'https://example.atlassian.net/wiki',
  confluenceOriginBase: 'https://example.atlassian.net',
  authorizationHeader: 'Basic abc',
};

export function tokenConnection(overrides: Partial<AtlassianConnectionRecord> = {}): AtlassianConnectionRecord {
  return {
    id: 'conn-1',
    authType: 'token',
    baseUrl: 'https://example.atlassian.net',
    accountEmail: 'a@b.com',
    apiToken: 'tok',
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

export function appConnection(overrides: Partial<AtlassianConnectionRecord> = {}): AtlassianConnectionRecord {
  return tokenConnection({
    authType: 'app',
    accountEmail: null,
    apiToken: null,
    oauthClientId: 'cid',
    oauthClientSecret: 'very-secret',
    cloudId: 'cloud-1',
    ...overrides,
  });
}

export function jiraConfig(overrides: Partial<ContextImportConfigRecord> = {}): ContextImportConfigRecord {
  return {
    id: 'cfg-1',
    clientId: 'client-1',
    provider: 'atlassian',
    importKind: ExternalImportKind.JIRA,
    atlassianConnectionId: 'conn-1',
    jql: 'project = FOO',
    importTargetTicketStatus: TicketStatus.DRAFT,
    ...overrides,
  };
}

export function confluenceConfig(overrides: Partial<ContextImportConfigRecord> = {}): ContextImportConfigRecord {
  return jiraConfig({ importKind: ExternalImportKind.CONFLUENCE, jql: null, cql: 'type = page', ...overrides });
}

/** Answer of `atlassianFetchJson`. */
export function answer(json: unknown, status = 200): { ok: boolean; status: number; json: unknown; text: string } {
  return { ok: status < 400, status, json, text: '' };
}

/** The import with a fake Agenstra around it. */
export class AtlassianTestServices {
  readonly connections = { findEntity: jest.fn(), storeCloudId: jest.fn().mockResolvedValue(undefined) };
  readonly tickets = { importUpsertTicket: jest.fn().mockResolvedValue({ id: 'ticket-1' }) };
  readonly knowledgeTree = {
    importUpsertKnowledgePage: jest.fn((page: { title: string }) => Promise.resolve({ id: `local-${page.title}` })),
    importListRelations: jest.fn().mockResolvedValue([]),
    importCreateRelation: jest.fn().mockResolvedValue({}),
  };
  readonly markers = {
    findMarker: jest.fn().mockResolvedValue(null),
    upsertMarkerFields: jest.fn().mockResolvedValue({}),
  };
  readonly settings = { importDisabled: false };
  readonly auth = new AtlassianAuthClient(this.connections);
  readonly relations = new ConfluenceRelationsService(this.knowledgeTree, this.markers);
  readonly jira = new JiraImportService(new JiraClient(), this.tickets, this.markers);
  readonly confluence = new ConfluenceImportService(
    new ConfluenceClient(),
    this.relations,
    this.knowledgeTree,
    this.markers,
  );
  readonly import = new AtlassianImport(this.connections, this.settings, this.auth, this.jira, this.confluence);

  /** Markers that are written can be read afterwards, like in the database. */
  rememberMarkers(): void {
    const stored = new Map<string, object>();

    this.markers.upsertMarkerFields.mockImplementation(async (_config: string, type: string, id: string, fields) => {
      stored.set(`${type}:${id}`, fields);
    });
    this.markers.findMarker.mockImplementation(
      async (_config: string, type: string, id: string) => stored.get(`${type}:${id}`) ?? null,
    );
  }
}
