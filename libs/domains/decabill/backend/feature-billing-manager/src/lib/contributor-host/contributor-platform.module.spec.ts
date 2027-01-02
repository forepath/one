import * as host from '@forepath/decabill/backend/util-contributor-host';
import { MODULE_METADATA } from '@nestjs/common/constants';

import { ContributorPlatformModule } from './contributor-platform.module';

jest.mock('../contributors/billing-contributor-host.module', () => ({ BillingContributorHostModule: class {} }));

describe('ContributorPlatformModule', () => {
  const read = (key: string): unknown[] => Reflect.getMetadata(key, ContributorPlatformModule);

  it('exports tokens only, each with an existing service behind it', () => {
    const exported = read(MODULE_METADATA.EXPORTS);
    const offers = read(MODULE_METADATA.PROVIDERS).filter(
      (provider): provider is { provide: unknown; useExisting: unknown } => typeof provider === 'object',
    );

    expect(exported.some((entry) => typeof entry === 'function')).toBe(false);
    expect(offers.map(({ provide }) => provide)).toEqual(exported);
    expect(offers.every(({ useExisting }) => typeof useExisting === 'function')).toBe(true);
  });

  it('offers every token of the host API', () => {
    const exported = read(MODULE_METADATA.EXPORTS);

    expect(exported).toEqual(
      expect.arrayContaining([host.SERVICES, host.SUBSCRIPTIONS, host.NODE_EXECUTION, host.NOTICES, host.AUDIT_LOG]),
    );
    expect(new Set(exported).size).toBe(exported.length);
  });
});
