import type { Type } from '@nestjs/common';

import { ALERT_MANAGER_NEST_REGISTRATION } from '../contributors/alert-manager/alert-manager.contributor.module';
import { APPLICATION_STORE_NEST_REGISTRATION } from '../contributors/application-store/application-store.contributor.module';
import { BACKUP_MANAGER_NEST_REGISTRATION } from '../contributors/backup-manager/backup-manager.contributor.module';
import { CONTAINER_MANAGER_NEST_REGISTRATION } from '../contributors/container-manager/container-manager.contributor.module';
import { DNS_MANAGER_NEST_REGISTRATION } from '../contributors/dns-manager/dns-manager.contributor.module';
import { DOMAIN_MANAGER_NEST_REGISTRATION } from '../contributors/domain-manager/domain-manager.contributor.module';
import { INTERCONNECT_NEST_REGISTRATION } from '../contributors/interconnect/interconnect.contributor.module';
import { NETWORK_MANAGER_NEST_REGISTRATION } from '../contributors/network-manager/network-manager.contributor.module';

import { registerContributorNestModules, type RegisteredContributorNestModule } from './contributor-nest.types';

const FIRST_PARTY_CONTRIBUTOR_NEST_REGISTRATIONS: RegisteredContributorNestModule[] = [
  CONTAINER_MANAGER_NEST_REGISTRATION,
  DNS_MANAGER_NEST_REGISTRATION,
  DOMAIN_MANAGER_NEST_REGISTRATION,
  NETWORK_MANAGER_NEST_REGISTRATION,
  INTERCONNECT_NEST_REGISTRATION,
  APPLICATION_STORE_NEST_REGISTRATION,
  BACKUP_MANAGER_NEST_REGISTRATION,
  ALERT_MANAGER_NEST_REGISTRATION,
];

export function resolveContributorNestImports(extra: RegisteredContributorNestModule[] = []): Type<unknown>[] {
  return registerContributorNestModules([...FIRST_PARTY_CONTRIBUTOR_NEST_REGISTRATIONS, ...extra]);
}
