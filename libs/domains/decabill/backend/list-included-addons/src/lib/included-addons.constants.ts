import alertManager from '@decabill/alert-manager';
import antivirus from '@decabill/antivirus';
import applicationStore from '@decabill/application-store';
import backupManager from '@decabill/backup-manager';
import containerManager from '@decabill/container-manager';
import dnsManager from '@decabill/dns-manager';
import domainManager from '@decabill/domain-manager';
import interconnect from '@decabill/interconnect';
import networkManager from '@decabill/network-manager';
import updateManager from '@decabill/update-manager';
import type { Registration } from '@forepath/shared/backend/util-contributors';

/** Add-ons in our images, in the order in which people see them. */
export const INCLUDED_ADDONS: readonly Registration[] = [
  containerManager,
  dnsManager,
  domainManager,
  antivirus,
  updateManager,
  networkManager,
  interconnect,
  applicationStore,
  backupManager,
  alertManager,
];
