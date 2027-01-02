import { MODULE_METADATA } from '@nestjs/common/constants';

import { AREA_HOST_MODULES } from './area-host-modules.constants';

jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

describe('AREA_HOST_MODULES', () => {
  it.each(AREA_HOST_MODULES.map((module) => [module.name, module] as const))(
    '%s exports tokens only, each with a service of its own behind it',
    (_name, module) => {
      const providers: unknown[] = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, module);
      const offers = providers.filter(
        (provider): provider is { provide: unknown; useExisting: unknown } => typeof provider === 'object',
      );

      expect(offers.length).toBeGreaterThan(0);
      expect(offers.map(({ provide }) => provide)).toEqual(Reflect.getMetadata(MODULE_METADATA.EXPORTS, module));
      expect(providers).toEqual(expect.arrayContaining(offers.map(({ useExisting }) => useExisting)));
    },
  );
});
