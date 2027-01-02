import * as host from '@forepath/agenstra/backend/util-contributor-host';
import { MODULE_METADATA } from '@nestjs/common/constants';

import { ContributorPlatformModule } from './contributor-platform.module';

jest.mock('../modules/clients.module', () => ({ ClientsModule: class {} }));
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
    ]);
    expect(offers.map(({ provide }) => provide)).toEqual(read(MODULE_METADATA.EXPORTS));
    expect(offers.every(({ useExisting }) => typeof useExisting === 'function')).toBe(true);
  });
});
