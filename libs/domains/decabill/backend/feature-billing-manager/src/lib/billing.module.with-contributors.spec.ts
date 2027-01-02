import { Module } from '@nestjs/common';

import { AlertManagerContributorModule } from './contributors/alert-manager/alert-manager.contributor.module';
import { BackupManagerContributorModule } from './contributors/backup-manager/backup-manager.contributor.module';
import {
  CONTAINER_MANAGER_NEST_REGISTRATION,
  ContainerManagerContributorModule,
} from './contributors/container-manager/container-manager.contributor.module';
import { InterconnectContributorModule } from './contributors/interconnect/interconnect.contributor.module';
import { NetworkManagerContributorModule } from './contributors/network-manager/network-manager.contributor.module';
import { resolveContributorNestImports } from './utils/contributor-nest-registration';

@Module({})
class ExtraContributorNestModule {}

describe('resolveContributorNestImports', () => {
  it('includes the built-in add-on modules', () => {
    const modules = resolveContributorNestImports([]);

    expect(modules).toEqual(
      expect.arrayContaining([
        ContainerManagerContributorModule,
        NetworkManagerContributorModule,
        InterconnectContributorModule,
        BackupManagerContributorModule,
        AlertManagerContributorModule,
        CONTAINER_MANAGER_NEST_REGISTRATION.nestModule,
      ]),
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
    expect(modules).toContain(ContainerManagerContributorModule);
  });

  it('rejects a duplicate Container Manager nestModule from extras', () => {
    expect(() =>
      resolveContributorNestImports([
        {
          source: 'addon',
          sourceKey: 'container-manager',
          nestModule: ExtraContributorNestModule,
        },
      ]),
    ).toThrow('Duplicate contributor nestModule registration');
  });
});
