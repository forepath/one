// archiver ships ESM only; controllers are loaded for metadata, never executed.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { auditPatRouteScopes, collectControllerClasses } from '@forepath/identity/backend';
import { buildCatalog, discoverPatRoutes, findUndescribedRoutes } from '@forepath/identity/backend/feature-mcp';
import { parse } from 'yaml';

import { BILLING_MCP_OPTIONS } from '../mcp/billing-mcp.options';

import { BILLING_PAT_SCOPES } from './billing-pat.scopes';

const libDir = join(__dirname, '..');

function findControllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) {
      return findControllerFiles(path);
    }

    return /\.controllers?\.ts$/.test(entry.name) ? [path] : [];
  });
}

describe('Decabill PAT route scopes', () => {
  const modules = findControllerFiles(libDir).map((file) => require(file) as Record<string, unknown>);
  const controllers = collectControllerClasses(modules);

  it('loads the controllers', () => {
    expect(controllers.length).toBeGreaterThan(30);
  });

  it('declares cataloged, level-consistent scopes on every PAT-reachable route', () => {
    expect(
      auditPatRouteScopes(controllers, {
        catalog: BILLING_PAT_SCOPES,
        // Admin enforced in services via ensureProjectAdmin (controllers also serve customers).
        inCodeAdminRoutes: [
          'ProjectMilestonesController.create',
          'ProjectMilestonesController.update',
          'ProjectMilestonesController.lock',
          'ProjectMilestonesController.delete',
          'ProjectTimeEntriesController.create',
          'ProjectTimeEntriesController.update',
          'ProjectTimeEntriesController.delete',
          'ProjectTicketsController.create',
          'ProjectTicketsController.update',
          'ProjectTicketsController.delete',
          'ProjectTicketAttachmentsController.upload',
          'ProjectTicketAttachmentsController.delete',
        ],
      }),
    ).toEqual([]);
  });

  describe('MCP operations', () => {
    const spec = (name: string) => parse(readFileSync(join(__dirname, '../../../spec', name), 'utf8')) as unknown;
    const openApi = spec('openapi.yaml');
    const asyncApi = spec('asyncapi.yaml') as { channels: Record<string, unknown> };
    const routes = discoverPatRoutes(controllers);

    it('describes every PAT-reachable route in the OpenAPI document', () => {
      expect(findUndescribedRoutes(routes, openApi)).toEqual([]);
    });

    it('covers every socket event or leaves it out on purpose', () => {
      const leftOut = new Set(['unsubscribeDashboardStatus', 'unsubscribeSubscriptionMeters', 'unsubscribeInventory']);
      const uncovered = BILLING_MCP_OPTIONS.sockets.flatMap((socket) => {
        const joins = [socket.defaultJoins, ...Object.values(socket.joins ?? {})].flat().map((join) => join.event);
        const covered = new Set([...joins, ...socket.actions.map((action) => action.event), 'forward']);

        return [...Object.keys(socket.inbound), ...Object.keys(socket.forward ?? {})].filter(
          (event) => !covered.has(event) && !leftOut.has(event),
        );
      });

      expect(uncovered).toEqual([]);
    });

    it('builds a catalog with unique ids, scopes and described socket operations', () => {
      const catalog = [
        ...buildCatalog({
          routes,
          openApiDocuments: [openApi],
          asyncApiDocument: asyncApi,
          sockets: BILLING_MCP_OPTIONS.sockets,
        }).values(),
      ];

      expect(catalog.filter((operation) => /_\d+$/.test(operation.id)).map((operation) => operation.id)).toEqual([]);
      expect(catalog.filter((operation) => operation.scopes.length === 0)).toEqual([]);
      expect(
        catalog.filter((item) => item.action && !item.action.payloadSchema).map((operation) => operation.id),
      ).toEqual([]);
      // Every operation can be described without unresolved references.
      expect(JSON.stringify(catalog.map((operation) => operation.http))).not.toContain('$ref');

      const access = Object.fromEntries(catalog.map((operation) => [operation.id, operation.access]));

      expect(access).toMatchObject({
        previewPricing: 'read',
        adminVoidInvoice: 'delete',
        cancelSubscription: 'delete',
        createSubscription: 'write',
        disableNetworkIps: 'delete',
        detachNetworkServicePreset: 'delete',
        deleteNetworkPreset: 'delete',
        alertsTestChannel: 'write',
        alertsRotateChannelSecret: 'delete',
        dissolveContainerSwarm: 'delete',
        removeContainerSwarmNode: 'delete',
        updateContainerSwarmNode: 'write',
        uncheckOwnCustomerTask: 'write',
        quickSearch: 'read',
      });
    });
  });
});
