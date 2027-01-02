import * as host from '@forepath/agenstra/backend/util-contributor-host';
import { MODULE_METADATA } from '@nestjs/common/constants';

import { AGENSTRA_NOTICE_VIEWERS } from '../notifications/agenstra-notification.tokens';

import { ContributorPlatformModule } from './contributor-platform.module';

jest.mock('../modules/clients.module', () => ({ ClientsModule: class {} }));
jest.mock('../modules/agenstra-notifications.module', () => ({ AgenstraNotificationsModule: class {} }));
jest.mock('../search/agenstra-search.module', () => ({ AgenstraSearchModule: class {} }));
jest.mock('../modules/context-import.module', () => ({ ContextImportModule: class {} }));

describe('ContributorPlatformModule', () => {
  const read = (key: string): unknown[] => Reflect.getMetadata(key, ContributorPlatformModule);

  it('offers every token of the host API, each with an existing service behind it', () => {
    const offers = read(MODULE_METADATA.PROVIDERS) as { provide: unknown; useExisting: unknown }[];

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
      AGENSTRA_NOTICE_VIEWERS,
    ]);
    expect(offers.map(({ provide }) => provide)).toEqual(read(MODULE_METADATA.EXPORTS));
    expect(offers.every(({ useExisting }) => typeof useExisting === 'function')).toBe(true);
  });
});
