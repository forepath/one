import type { Type } from '@nestjs/common';

import { ALERT_MANAGER_NEST_REGISTRATION } from '../contributors/alert-manager/alert-manager.contributor.module';
import { APPLICATION_STORE_NEST_REGISTRATION } from '../contributors/application-store/application-store.contributor.module';
import { BACKUP_MANAGER_NEST_REGISTRATION } from '../contributors/backup-manager/backup-manager.contributor.module';

import { registerContributorNestModules, type RegisteredContributorNestModule } from './contributor-nest.types';

const FIRST_PARTY_CONTRIBUTOR_NEST_REGISTRATIONS: RegisteredContributorNestModule[] = [
  APPLICATION_STORE_NEST_REGISTRATION,
  BACKUP_MANAGER_NEST_REGISTRATION,
  ALERT_MANAGER_NEST_REGISTRATION,
];

export function resolveContributorNestImports(extra: RegisteredContributorNestModule[] = []): Type<unknown>[] {
  return registerContributorNestModules([...FIRST_PARTY_CONTRIBUTOR_NEST_REGISTRATIONS, ...extra]);
}
