import alertManager from '@decabill/alert-manager-console';
import antivirus from '@decabill/antivirus-console';
import applicationStore from '@decabill/application-store-console';
import backupManager from '@decabill/backup-manager-console';
import containerManager from '@decabill/container-manager-console';
import dnsManager from '@decabill/dns-manager-console';
import domainManager from '@decabill/domain-manager-console';
import interconnect from '@decabill/interconnect-console';
import networkManager from '@decabill/network-manager-console';
import updateManager from '@decabill/update-manager-console';
import type { DecabillUi } from '@forepath/decabill/frontend/util-contributor-host';

/** Console parts of the contributors that are libraries of their own. */
export const CONTRIBUTOR_UIS: readonly DecabillUi[] = [
  dnsManager,
  containerManager,
  antivirus,
  domainManager,
  interconnect,
  networkManager,
  updateManager,
  applicationStore,
  backupManager,
  alertManager,
];
