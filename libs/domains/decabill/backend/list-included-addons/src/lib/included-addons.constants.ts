import antivirus from '@decabill/antivirus';
import dnsManager from '@decabill/dns-manager';
import networkManager from '@decabill/network-manager';
import updateManager from '@decabill/update-manager';
import type { Registration } from '@forepath/shared/backend/util-contributors';

/** Add-ons in our images, in the order in which people see them. */
export const INCLUDED_ADDONS: readonly Registration[] = [dnsManager, antivirus, updateManager, networkManager];
