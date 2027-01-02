import { WORKSPACES_SETTINGS } from './constants/workspaces.settings';
import area from './workspaces.area';

describe('workspaces area', () => {
  it('offers its interface to other areas, and nothing that hands out credentials', () => {
    expect(area.key).toBe('workspaces');
    expect(area.provides?.map(({ token }) => token)).toMatchInlineSnapshot(`
      [
        "api:area:workspaces/records@1",
        "api:area:workspaces/access@1",
        "api:area:workspaces/administration@1",
        "api:area:workspaces/agents@1",
        "api:area:workspaces/isolation@1",
        "api:area:workspaces/agent-manager@1",
        "api:area:workspaces/agent-manager-sockets@1",
        "api:area:workspaces/agent-manager-states@1",
        "api:area:workspaces/environment-requests@1",
      ]
    `);
  });

  it('keeps the protection of the network out of the settings page', () => {
    expect(WORKSPACES_SETTINGS.definitions).toEqual([]);
    expect(WORKSPACES_SETTINGS.variables.map(({ env }) => env)).toEqual(
      expect.arrayContaining(['CLIENT_ENDPOINT_ALLOWED_HOSTS', 'CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED']),
    );
  });
});
