import { spoolJobErrorMessage } from '@forepath/decabill/frontend/data-access-billing-console';

/** Message of a failed (spooled) download: the spool job's error, else a generic text. */
export function billingDownloadErrorMessage(error: unknown): string {
  return (
    spoolJobErrorMessage(error) ??
    $localize`:@@featureBillingDownload-failed:The file could not be downloaded. Check the Spooler page for details.`
  );
}
