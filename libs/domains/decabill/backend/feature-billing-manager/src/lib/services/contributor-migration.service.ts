import type { ContributorJobSource } from '@forepath/decabill/backend/util-contributor-host';
import {
  type ContributorMigration,
  contributorMigrationName,
  contributorMigrationsOf,
  RegistrationSet,
  runContributorMigrations,
} from '@forepath/shared/backend/util-contributors';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { MigrationInterface } from 'typeorm';
import { DataSource } from 'typeorm';

import { DECABILL_APPLICATION } from '../contributor-host/decabill-application';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { ProviderModuleRegistryService } from './provider-module-registry.service';
import { ScriptModuleRegistryService } from './script-module-registry.service';

@Injectable()
export class ContributorMigrationService {
  private readonly logger = new Logger(ContributorMigrationService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly integratedStackRegistry: IntegratedStackRegistryService,
    private readonly scriptModuleRegistry: ScriptModuleRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    @Optional() private readonly registrations?: RegistrationSet,
  ) {}

  listRegistered(): ContributorMigration[] {
    return [
      ...this.migrationsOf('provider', this.providerModuleRegistry.list()),
      ...this.migrationsOf('addon', this.addonModuleRegistry.list()),
      ...this.migrationsOf('integrated', this.integratedStackRegistry.list()),
      ...this.migrationsOf('script', this.scriptModuleRegistry.list()),
      ...contributorMigrationsOf(this.registrations?.registrations ?? [], DECABILL_APPLICATION),
    ];
  }

  async runPending(): Promise<void> {
    await runContributorMigrations(this.dataSource, this.listRegistered(), this.logger);
  }

  private migrationsOf(
    source: ContributorJobSource,
    modules: ReadonlyArray<{ key?: string; id?: string; migrations?: Array<new () => MigrationInterface> }>,
  ): ContributorMigration[] {
    return modules.flatMap(({ key, id, migrations = [] }) =>
      migrations.map((factory) => ({
        name: contributorMigrationName(source, key ?? id ?? '', factory.name),
        factory,
      })),
    );
  }
}
