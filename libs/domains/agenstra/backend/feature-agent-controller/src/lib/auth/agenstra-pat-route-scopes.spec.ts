import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { auditPatRouteScopes, collectControllerClasses } from '@forepath/identity/backend';
import { buildCatalog, discoverPatRoutes, findUndescribedRoutes } from '@forepath/identity/backend/feature-mcp';
import { parse } from 'yaml';

import { AdminActionCenterController } from '../controllers/admin-action-center.controller';
import { AdminControllerSettingsController } from '../controllers/admin-controller-settings.controller';
import { AdminOpencodeConfigController } from '../controllers/admin-opencode-config.controller';
import { AdminOpencodeLayerFilesController } from '../controllers/admin-opencode-layer-files.controller';
import { AdminOverviewController } from '../controllers/admin-overview.controller';
import { ContextImportController } from '../controllers/context-import.controller';
import { DeploymentConnectionsController } from '../controllers/deployment-connections.controller';
import { AGENSTRA_MCP_OPTIONS } from '../mcp/agenstra-mcp.options';

import { AGENSTRA_PAT_SCOPES } from './agenstra-pat.scopes';

const controllersDir = join(__dirname, '..', 'controllers');

describe('Agenstra PAT route scopes', () => {
  const modules = readdirSync(controllersDir)
    .filter((file) => file.endsWith('.controller.ts'))
    .map((file) => require(join(controllersDir, file)) as Record<string, unknown>);
  const controllers = collectControllerClasses(modules);

  it('loads the controllers', () => {
    expect(controllers.length).toBeGreaterThan(20);
  });

  it('declares cataloged, level-consistent scopes on every PAT-reachable route', () => {
    expect(
      auditPatRouteScopes(controllers, {
        catalog: AGENSTRA_PAT_SCOPES,
        // Admin enforced in code via assertAdmin (no @UsersRoles on these controllers).
        inCodeAdminControllers: [
          AdminActionCenterController,
          AdminOverviewController,
          AdminControllerSettingsController,
          AdminOpencodeConfigController,
          AdminOpencodeLayerFilesController,
          ContextImportController,
          DeploymentConnectionsController,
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
      const leftOut = new Set([
        // REST covers these.
        'chat',
        'restoreChat',
        'cancelChatPlan',
        // Only meaningful for an open browser window.
        'logout',
        'fileUpdate',
        'setActiveEnvironment',
      ]);
      const uncovered = AGENSTRA_MCP_OPTIONS.sockets.flatMap((socket) => {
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
          sockets: AGENSTRA_MCP_OPTIONS.sockets,
        }).values(),
      ];

      expect(catalog.filter((operation) => /_\d+$/.test(operation.id)).map((operation) => operation.id)).toEqual([]);
      expect(catalog.filter((operation) => operation.scopes.length === 0)).toEqual([]);
      expect(
        catalog.filter((item) => item.action && !item.action.payloadSchema).map((operation) => operation.id),
      ).toEqual([]);
      // Every operation can be described without unresolved references.
      expect(JSON.stringify(catalog.map((operation) => operation.http))).not.toContain('$ref');
    });
  });
});
