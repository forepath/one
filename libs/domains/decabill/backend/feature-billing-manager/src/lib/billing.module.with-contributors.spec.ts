import { Module } from '@nestjs/common';

import {
  ALERT_MANAGER_NEST_REGISTRATION,
  AlertManagerContributorModule,
} from './contributors/alert-manager/alert-manager.contributor.module';
import { BackupManagerContributorModule } from './contributors/backup-manager/backup-manager.contributor.module';
import { resolveContributorNestImports } from './utils/contributor-nest-registration';

@Module({})
class ExtraContributorNestModule {}

describe('resolveContributorNestImports', () => {
  it('includes the built-in add-on modules', () => {
    const modules = resolveContributorNestImports([]);

    expect(modules).toEqual(
      expect.arrayContaining([BackupManagerContributorModule, ALERT_MANAGER_NEST_REGISTRATION.nestModule]),
    );
  });

  it('includes extra contributor nest modules', () => {
    const extra = {
      source: 'addon' as const,
      sourceKey: 'acme-ops',
      nestModule: ExtraContributorNestModule,
    };
    const modules = resolveContributorNestImports([extra]);

    expect(modules).toContain(ExtraContributorNestModule);
    expect(modules).toContain(AlertManagerContributorModule);
  });

  it('rejects a duplicate Alerts nestModule from extras', () => {
    expect(() =>
      resolveContributorNestImports([
        {
          source: 'addon',
          sourceKey: 'alert-manager',
          nestModule: ExtraContributorNestModule,
        },
      ]),
    ).toThrow('Duplicate contributor nestModule registration');
  });
});
