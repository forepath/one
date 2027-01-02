import { CONSOLE_SESSIONS, NOTICE_RULES } from '@agenstra/notifications-api';
import * as workspaces from '@agenstra/workspaces-api';
import * as host from '@forepath/agenstra/backend/util-contributor-host';
import { MODULE_METADATA } from '@nestjs/common/constants';

import { AGENSTRA_NOTICE_RULES } from '../notifications/agenstra-notice-rules.constants';

import { ContributorPlatformModule } from './contributor-platform.module';

jest.mock('../modules/agenstra-updates.module', () => ({ AgenstraUpdatesModule: class {} }));
jest.mock('../modules/clients.module', () => ({ ClientsModule: class {} }));
jest.mock('../search/agenstra-search.module', () => ({ AgenstraSearchModule: class {} }));
jest.mock('../modules/context-import.module', () => ({ ContextImportModule: class {} }));

describe('ContributorPlatformModule', () => {
  const read = (key: string): unknown[] => Reflect.getMetadata(key, ContributorPlatformModule);

  it('offers every token of the host API, each with an existing service behind it', () => {
    const offers = read(MODULE_METADATA.PROVIDERS) as { provide: unknown; useExisting: unknown; useValue?: unknown }[];

    expect(read(MODULE_METADATA.EXPORTS)).toEqual([
      host.TICKETS,
      host.KNOWLEDGE_TREE,
      host.IMPORT_MARKERS,
      host.ATLASSIAN_CONNECTIONS,
      host.WORKSPACE_ACCESS,
      host.WORKSPACES,
      host.WORKSPACE_ENVIRONMENTS,
      host.AGENT_MANAGER,
      host.ENVIRONMENT_FILES,
      host.CONFIGURATION_NOTICES,
      host.SEARCH_INDEX,
      CONSOLE_SESSIONS,
      workspaces.MANAGER_STATE_STORE,
      NOTICE_RULES,
    ]);
    const tokens = offers.filter(({ provide }) => !!provide);

    expect(tokens.map(({ provide }) => provide)).toEqual(read(MODULE_METADATA.EXPORTS));
    expect(tokens.pop()?.useValue).toBe(AGENSTRA_NOTICE_RULES);
    expect(tokens.filter(({ useExisting }) => typeof useExisting !== 'function').map(({ provide }) => provide)).toEqual(
      [host.WORKSPACE_ACCESS, host.WORKSPACES, host.AGENT_MANAGER],
    );
  });

  it('translates the names of the host API for contributors', async () => {
    const offers = read(MODULE_METADATA.PROVIDERS) as { provide: unknown; useFactory(api: object): never }[];
    const find = (token: unknown) => offers.find(({ provide }) => provide === token);
    const request = { user: { id: 'u1' } };
    const access = { ensureManagementAccess: jest.fn(), ensureAdministrator: jest.fn(), getUserId: () => 'u1' };
    const rules: host.WorkspaceAccessApi = find(host.WORKSPACE_ACCESS)!.useFactory(access);
    const records: host.WorkspacesApi = find(host.WORKSPACES)!.useFactory({ listIds: async () => ['w1'] });

    await rules.ensureManagementAccess('w1', request);
    rules.ensureAdministrator(request);

    expect(access.ensureManagementAccess).toHaveBeenCalledWith('w1', request);
    expect(access.ensureAdministrator).toHaveBeenCalledWith(request);
    expect(rules.findUserId(request)).toBe('u1');
    await expect(records.findAllIds()).resolves.toEqual(['w1']);
  });
});
