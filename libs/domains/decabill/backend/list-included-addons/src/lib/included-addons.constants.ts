import antivirus from '@decabill/antivirus';
import updateManager from '@decabill/update-manager';
import type { Registration } from '@forepath/shared/backend/util-contributors';

/** Add-ons in our images, in the order in which people see them. */
export const INCLUDED_ADDONS: readonly Registration[] = [antivirus, updateManager];
