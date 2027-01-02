import { Module } from '@nestjs/common';

import { resolveContributorNestImports } from './utils/contributor-nest-registration';

@Module({})
class ExtraContributorNestModule {}

describe('resolveContributorNestImports', () => {
  it('includes extra contributor nest modules', () => {
    const extra = {
      source: 'addon' as const,
      sourceKey: 'acme-ops',
      nestModule: ExtraContributorNestModule,
    };
    const modules = resolveContributorNestImports([extra]);

    expect(modules).toEqual([ExtraContributorNestModule]);
  });

  it('refuses a package that takes the key of a built-in add-on', () => {
    const extra = { source: 'addon' as const, sourceKey: 'application-store', nestModule: ExtraContributorNestModule };

    expect(() => resolveContributorNestImports([extra], [{ key: 'application-store', family: 'addon' }])).toThrow(
      'Duplicate contributor nestModule registration',
    );
  });
});
