import { PROVISIONED_SERVER_LISTENERS } from '@agenstra/provisioning-api';
import { WORKSPACE_DETAILS, WORKSPACE_LISTENERS, WORKSPACE_REMOVERS } from '@agenstra/workspaces-api';

import { createRegistrations } from './registrations';

/**
 * Workspaces do not know who belongs to them, so a registration that is missing goes unnoticed: servers would stay at
 * the provider, and the search would find workspaces that are gone.
 */
describe('What other areas add to workspaces', () => {
  const contributionsOf = ({ id }: { id: string }): string[] =>
    createRegistrations().registrations.flatMap(({ key, contributes = [] }) =>
      contributes
        .filter(({ type }) => type === id)
        .map(({ value }) => `${key}: ${typeof value === 'function' ? value.name : 'object'}`),
    );

  it('shows which workspaces run on servers of the application', () => {
    expect(contributionsOf(WORKSPACE_DETAILS)).toEqual(['provisioning: ServersOfWorkspacesService']);
  });

  it('deletes these servers together with the workspace', () => {
    expect(contributionsOf(WORKSPACE_REMOVERS)).toEqual(['provisioning: ServersOfWorkspacesService']);
  });

  it('tells the statistics about every change, and then the search', () => {
    expect(contributionsOf(WORKSPACE_LISTENERS)).toEqual([
      'statistics: StatisticsOfWorkspacesService',
      'search: SearchOfWorkspacesService',
    ]);
  });

  it('also tells the statistics about servers', () => {
    expect(contributionsOf(PROVISIONED_SERVER_LISTENERS)).toEqual(['statistics: StatisticsOfServersService']);
  });
});
