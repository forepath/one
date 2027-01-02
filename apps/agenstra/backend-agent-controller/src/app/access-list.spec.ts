import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { AGENSTRA_MCP_OPTIONS, AGENSTRA_PAT_SCOPES } from '@forepath/agenstra/backend/feature-agent-controller';
import { auditPatRouteScopes } from '@forepath/identity/backend';
import { buildCatalog, discoverPatRoutes, findUndescribedRoutes } from '@forepath/identity/backend/feature-mcp';
import { collectAccess, compareAccessList, findAccessProblems } from '@forepath/shared/backend/util-access';
import { compareUnprotectedRoutes } from '@forepath/shared/backend/util-versions';
import { parse } from 'yaml';

const ENVIRONMENT = {
  AUTHENTICATION_METHOD: 'users',
  CACHE_CLIENT: 'ioredis',
  SAML_IDP_CERT: 'test',
  SAML_IDP_SSO_URL: 'https://idp.test/sso',
  SAML_SP_ACS_URL: 'https://app.test/acs',
  SAML_FRONTEND_CALLBACK_URL: 'https://app.test/callback',
};
/** These check in the code that the user is an administrator. */
const ADMIN_IN_CODE =
  /^(AdminActionCenter|AdminOverview|AdminOpencodeConfig|AdminOpencodeLayerFiles|ContextImport|DeploymentConnections|Settings|WebhookEndpoints)Controller$|^UpdatesController_/;
const ROOT = join(__dirname, '../../../../..');
const SPEC_DIRECTORY = join(ROOT, 'dist/api-description/agent-controller');

describe('access to the application', () => {
  const before = { ...process.env };
  let access: Awaited<ReturnType<typeof collectAccess>>;

  beforeAll(async () => {
    Object.assign(process.env, ENVIRONMENT);
    const { AppModule } = await import('./app.module');

    access = await collectAccess(AppModule.register());
  }, 180_000);

  afterAll(() => {
    process.env = before;
  });

  it('finds the routes and live connections of all modules', () => {
    expect(access.routes.length).toBeGreaterThan(310);
    expect(access.live).toHaveLength(7);
  });

  it('knows who may use each of them', () => {
    expect(findAccessProblems(access.routes, access.live)).toEqual([]);
  });

  it('also knows it for the other ways to sign in', async () => {
    const { OidcAuthModule, SamlAuthModule } = await import('@forepath/identity/backend');
    const options = { patScopeCatalog: [], jwtAudience: 'test' };

    for (const module of [OidcAuthModule.register(options), SamlAuthModule.register(options)]) {
      const { routes, live } = await collectAccess(module);

      expect(routes.length).toBeGreaterThan(5);
      expect(findAccessProblems(routes, live)).toEqual([]);
    }
  });

  // Every difference has to be intended. The README of util-access says how to write the list again.
  it('is the same as in access-list.txt', () => {
    const { stored, current } = compareAccessList(join(__dirname, '../../access-list.txt'), access, process.env);

    expect(current).toEqual(stored);
  });

  // The README of util-versions says how to take a route out of the file. It never gets new ones.
  it('protects changes from being overwritten, apart from the routes in unprotected-routes.txt', () => {
    const file = join(__dirname, '../../unprotected-routes.txt');

    expect(compareUnprotectedRoutes(file, access.controllers, process.env)).toEqual({ added: [], done: [] });
  });

  // Several areas have routes below /clients. The application takes the first one that fits.
  it.each([
    ['GET /clients/provisioning/providers', undefined],
    ['GET /clients/provisioning/providers/acme/server-types', 'GET /clients/provisioning/providers/:x/server-types'],
    ['GET /clients/provisioning/providers/acme/locations', 'GET /clients/provisioning/providers/:x/locations'],
    ['POST /clients/provisioning/provision', undefined],
    ['GET /clients/w1/provisioning/info', 'GET /clients/:x/provisioning/info'],
    ['DELETE /clients/w1/provisioning', 'DELETE /clients/:x/provisioning'],
    ['GET /clients/w1', 'GET /clients/:x'],
  ])('answers %s with the route for it', (request, expected = request) => {
    const fits = (route: string): boolean => {
      const pattern = route.replace(/\*\w+/g, '.+').replace(/:\w+/g, '[^/]+');

      return new RegExp(`^${pattern}$`).test(request);
    };

    expect(access.routes.find(({ route }) => fits(route))?.route.replace(/:\w+/g, ':x')).toBe(expected);
  });

  it('declares cataloged, level-consistent scopes on every PAT-reachable route', () => {
    expect(
      auditPatRouteScopes(access.controllers, {
        catalog: AGENSTRA_PAT_SCOPES,
        inCodeAdminControllers: access.controllers.filter(({ name }) => ADMIN_IN_CODE.test(name)),
      }),
    ).toEqual([]);
  });

  describe('MCP operations', () => {
    execFileSync('node', [join(ROOT, 'tools/api-description/merge.mjs'), 'agent-controller']);

    const spec = (name: string) => parse(readFileSync(join(SPEC_DIRECTORY, name), 'utf8')) as unknown;
    const openApi = spec('openapi.yaml');
    const asyncApi = spec('asyncapi.yaml') as { channels: Record<string, unknown> };
    let routes: ReturnType<typeof discoverPatRoutes>;

    beforeAll(() => {
      routes = discoverPatRoutes(access.controllers);
    });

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
