import antivirus from '@decabill/antivirus-console';
import updateManager from '@decabill/update-manager-console';
import type { DecabillUi } from '@forepath/decabill/frontend/util-contributor-host';

/** Console parts of the contributors that are libraries of their own. */
export const CONTRIBUTOR_UIS: readonly DecabillUi[] = [antivirus, updateManager];
