import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { NotFoundException, type ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';

import { ClientAgentMembershipAccess } from './client-agent-membership.access';

// The application's own test keeps this list equal to its real routes.
const ACCESS_LIST = join(__dirname, '../../../../../../../../apps/agenstra/backend-agent-controller/access-list.txt');
const WORKSPACE = 'workspace-1';
const FOREIGN_AGENT = 'agent-of-others';

function listRoutes(): string[] {
  return readFileSync(ACCESS_LIST, 'utf8')
    .split('\n')
    .map((line) => /^([A-Z]+ \/\S*): /.exec(line)?.[1])
    .filter((route): route is string => !!route);
}

/** Sends a request for an agent of another workspace to the route. */
async function findsForeignAgent(route: string): Promise<boolean> {
  const path = `/api${route.split(' ')[1]}`;
  const names = [...path.matchAll(/:(\w+)/g)].map(([, name]) => name);
  const params = Object.fromEntries(names.map((name) => [name, name === 'agentId' ? FOREIGN_AGENT : WORKSPACE]));
  const isMember = jest.fn(async (clientId: string, agentId: string) => {
    expect([clientId, agentId]).toEqual([WORKSPACE, FOREIGN_AGENT]);

    return false;
  });
  const handle = jest.fn(() => of('answered'));
  const context = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ route: { path }, params }) }),
  } as unknown as ExecutionContext;

  try {
    await firstValueFrom(new ClientAgentMembershipAccess({ isMember } as never).intercept(context, { handle }));
  } catch (error) {
    expect(error).toBeInstanceOf(NotFoundException);
    expect(handle).not.toHaveBeenCalled();

    return false;
  }

  expect(isMember).not.toHaveBeenCalled();

  return true;
}

describe('routes that the membership of agents protects', () => {
  const routes = listRoutes();
  const open: string[] = [];
  const closed: string[] = [];

  beforeAll(async () => {
    for (const route of routes) ((await findsForeignAgent(route)) ? open : closed).push(route);
  });

  it('knows the routes of the application', () => {
    expect(routes.length).toBeGreaterThan(310);
  });

  it('refuses agents of other workspaces on every route of an agent of a workspace', () => {
    const ofAgents = routes.filter((route) => /\/clients\/:\w+\/agents\/:/.test(route));

    expect(closed).toEqual(ofAgents);
    expect(closed.length).toBeGreaterThanOrEqual(96);
  });

  // Routes of a whole workspace check the access themselves. A new entry with an agent id needs a reason.
  it('leaves only these routes with the id of an agent alone', () => {
    expect(open.filter((route) => /:agentId|agents\/:/.test(route))).toMatchInlineSnapshot(`[]`);
  });
});
