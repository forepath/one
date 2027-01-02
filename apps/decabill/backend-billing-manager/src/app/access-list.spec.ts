import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BILLING_MCP_OPTIONS, billingPatScopes } from '@forepath/decabill/backend';
import { auditPatRouteScopes, UserRole } from '@forepath/identity/backend';
import { buildCatalog, discoverPatRoutes, findUndescribedRoutes } from '@forepath/identity/backend/feature-mcp';
import { collectAccess, compareAccessList, findAccessProblems } from '@forepath/shared/backend/util-access';
import { compareUnprotectedRoutes } from '@forepath/shared/backend/util-versions';
import { parse } from 'yaml';

import { createRegistrations } from '../registrations';

const ENVIRONMENT = {
  AUTHENTICATION_METHOD: 'users',
  CACHE_CLIENT: 'ioredis',
  SAML_IDP_CERT: 'test',
  SAML_IDP_SSO_URL: 'https://idp.test/sso',
  SAML_SP_ACS_URL: 'https://app.test/acs',
  SAML_FRONTEND_CALLBACK_URL: 'https://app.test/callback',
};
/** These check in the code that the user is an administrator. */
const ADMIN_IN_CODE = /^(UpdatesController_|WebhookEndpointsController$)/;
const ROOT = join(__dirname, '../../../../..');
const SPEC_DIRECTORY = join(ROOT, 'dist/api-description/billing-manager');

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
    expect(access.routes.length).toBeGreaterThan(1390);
    expect(access.live).toHaveLength(7);
  });

  it('knows who may use each of them', () => {
    expect(findAccessProblems(access.routes, access.live)).toEqual([]);
  });

  it('also knows it for the other ways to sign in', async () => {
    const { createBillingOidcAuthModule, createBillingSamlAuthModule } = await import('../sign-in/sign-in.modules');

    for (const module of [
      createBillingOidcAuthModule(billingPatScopes()),
      createBillingSamlAuthModule(billingPatScopes()),
    ]) {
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

  it('declares cataloged, level-consistent scopes on every PAT-reachable route', () => {
    expect(
      auditPatRouteScopes(access.controllers, {
        catalog: billingPatScopes(createRegistrations()),
        inCodeAdminControllers: access.controllers.filter(({ name }) => ADMIN_IN_CODE.test(name)),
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

  describe('roles', () => {
    /** Managers may not change the settings of a tenant, nor the records of employees, nor see the queues and packages. */
    const adminOnly =
      /^(AdminEmployeeProfiles|AdminSigningKeys|IdentityApps|McpSettings|Packages|Queues|Settings)Controller\./;
    const gated = () =>
      access.routes.filter(({ roles }) => roles.includes(UserRole.ADMIN) || roles.includes(UserRole.MANAGER));

    it('opens every admin route to managers, except the settings, employees, queues and packages', () => {
      expect(gated().length).toBeGreaterThan(700);
      expect(
        gated()
          .filter(({ handler, roles }) => adminOnly.test(handler) === roles.includes(UserRole.MANAGER))
          .map(({ route, roles }) => `${route}: ${roles.join(', ')}`),
      ).toEqual([]);
    });

    it('never opens a route to managers but not to administrators', () => {
      expect(gated().filter(({ roles }) => !roles.includes(UserRole.ADMIN))).toEqual([]);
    });
  });

  describe('MCP operations', () => {
    execFileSync('node', [join(ROOT, 'tools/api-description/merge.mjs'), 'billing-manager']);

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
