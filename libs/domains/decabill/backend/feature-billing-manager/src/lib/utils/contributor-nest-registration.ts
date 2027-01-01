import type { Type } from '@nestjs/common';

import { AGENSTRA_CONTROLLER_NEST_REGISTRATION } from '../contributors/agenstra-controller/agenstra-controller.contributor.module';
import { AGENSTRA_MANAGER_NEST_REGISTRATION } from '../contributors/agenstra-manager/agenstra-manager.contributor.module';
import { ALERT_MANAGER_NEST_REGISTRATION } from '../contributors/alert-manager/alert-manager.contributor.module';
import { ANTIVIRUS_NEST_REGISTRATION } from '../contributors/antivirus/antivirus.contributor.module';
import { APPLICATION_STORE_NEST_REGISTRATION } from '../contributors/application-store/application-store.contributor.module';
import { AWS_NEST_REGISTRATION } from '../contributors/aws/aws.contributor.module';
import { AZURE_NEST_REGISTRATION } from '../contributors/azure/azure.contributor.module';
import { BACKUP_MANAGER_NEST_REGISTRATION } from '../contributors/backup-manager/backup-manager.contributor.module';
import { CLOUDFLARE_REGISTRAR_NEST_REGISTRATION } from '../contributors/cloudflare-registrar/cloudflare-registrar.contributor.module';
import { CONTAINER_MANAGER_NEST_REGISTRATION } from '../contributors/container-manager/container-manager.contributor.module';
import { DATAFOREST_NEST_REGISTRATION } from '../contributors/dataforest/dataforest.contributor.module';
import { DECABILL_BILLING_NEST_REGISTRATION } from '../contributors/decabill-billing/decabill-billing.contributor.module';
import { DIGITAL_OCEAN_NEST_REGISTRATION } from '../contributors/digital-ocean/digital-ocean.contributor.module';
import { DNS_MANAGER_NEST_REGISTRATION } from '../contributors/dns-manager/dns-manager.contributor.module';
import { DOMAIN_MANAGER_NEST_REGISTRATION } from '../contributors/domain-manager/domain-manager.contributor.module';
import { DYNADOT_NEST_REGISTRATION } from '../contributors/dynadot/dynadot.contributor.module';
import { HETZNER_NEST_REGISTRATION } from '../contributors/hetzner/hetzner.contributor.module';
import { INTERCONNECT_NEST_REGISTRATION } from '../contributors/interconnect/interconnect.contributor.module';
import { LINODE_NEST_REGISTRATION } from '../contributors/linode/linode.contributor.module';
import { NETWORK_MANAGER_NEST_REGISTRATION } from '../contributors/network-manager/network-manager.contributor.module';
import { OPENSRS_NEST_REGISTRATION } from '../contributors/opensrs/opensrs.contributor.module';
import { RESELLERINTERFACE_NEST_REGISTRATION } from '../contributors/resellerinterface/resellerinterface.contributor.module';
import { UPDATE_MANAGER_NEST_REGISTRATION } from '../contributors/update-manager/update-manager.contributor.module';
import { VULTR_NEST_REGISTRATION } from '../contributors/vultr/vultr.contributor.module';

import { registerContributorNestModules, type RegisteredContributorNestModule } from './contributor-nest.types';

const FIRST_PARTY_CONTRIBUTOR_NEST_REGISTRATIONS: RegisteredContributorNestModule[] = [
  HETZNER_NEST_REGISTRATION,
  DIGITAL_OCEAN_NEST_REGISTRATION,
  VULTR_NEST_REGISTRATION,
  LINODE_NEST_REGISTRATION,
  AWS_NEST_REGISTRATION,
  AZURE_NEST_REGISTRATION,
  DATAFOREST_NEST_REGISTRATION,
  OPENSRS_NEST_REGISTRATION,
  DYNADOT_NEST_REGISTRATION,
  RESELLERINTERFACE_NEST_REGISTRATION,
  CLOUDFLARE_REGISTRAR_NEST_REGISTRATION,
  CONTAINER_MANAGER_NEST_REGISTRATION,
  DNS_MANAGER_NEST_REGISTRATION,
  DOMAIN_MANAGER_NEST_REGISTRATION,
  ANTIVIRUS_NEST_REGISTRATION,
  UPDATE_MANAGER_NEST_REGISTRATION,
  NETWORK_MANAGER_NEST_REGISTRATION,
  INTERCONNECT_NEST_REGISTRATION,
  APPLICATION_STORE_NEST_REGISTRATION,
  BACKUP_MANAGER_NEST_REGISTRATION,
  ALERT_MANAGER_NEST_REGISTRATION,
  AGENSTRA_CONTROLLER_NEST_REGISTRATION,
  AGENSTRA_MANAGER_NEST_REGISTRATION,
  DECABILL_BILLING_NEST_REGISTRATION,
];

export function resolveContributorNestImports(extra: RegisteredContributorNestModule[] = []): Type<unknown>[] {
  return registerContributorNestModules([...FIRST_PARTY_CONTRIBUTOR_NEST_REGISTRATIONS, ...extra]);
}
