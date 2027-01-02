import documents from '@decabill/documents-console';
import files from '@decabill/files-console';
import notifications from '@decabill/notifications-console';
import output from '@decabill/output-console';
import platform from '@decabill/platform-console';
import profiles from '@decabill/profiles-console';
import search from '@decabill/search-console';
import signing from '@decabill/signing-console';
import taxCurrency from '@decabill/tax-currency-console';
import type { DecabillUi } from '@forepath/decabill/frontend/util-contributor-host';

/** Console parts of the business areas that are libraries of their own. Their pages are in `app.routes.ts`. */
export const AREA_UIS: readonly DecabillUi[] = [
  documents,
  files,
  notifications,
  output,
  platform,
  profiles,
  search,
  signing,
  taxCurrency,
];
