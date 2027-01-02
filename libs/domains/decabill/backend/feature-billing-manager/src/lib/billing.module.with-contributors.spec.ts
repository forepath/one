import { Module } from '@nestjs/common';

import { ApplicationStoreContributorModule } from './contributors/application-store/application-store.contributor.module';
import { BackupManagerContributorModule } from './contributors/backup-manager/backup-manager.contributor.module';
import { resolveContributorNestImports } from './utils/contributor-nest-registration';

@Module({})
class ExtraContributorNestModule {}

describe('resolveContributorNestImports', () => {
  it('includes the built-in add-on modules', () => {
    const modules = resolveContributorNestImports([]);

    expect(modules).toEqual([ApplicationStoreContributorModule, BackupManagerContributorModule]);
  });

  it('includes extra contributor nest modules', () => {
    const extra = {
      source: 'addon' as const,
      sourceKey: 'acme-ops',
      nestModule: ExtraContributorNestModule,
    };
    const modules = resolveContributorNestImports([extra]);

    expect(modules).toContain(ExtraContributorNestModule);
    expect(modules).toContain(BackupManagerContributorModule);
  });

  it('rejects a duplicate Backups nestModule from extras', () => {
    expect(() =>
      resolveContributorNestImports([
        {
          source: 'addon',
          sourceKey: 'backup-manager',
          nestModule: ExtraContributorNestModule,
        },
      ]),
    ).toThrow('Duplicate contributor nestModule registration');
  });
});
