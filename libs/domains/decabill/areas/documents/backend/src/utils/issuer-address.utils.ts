import type { IssuerProfile } from '@decabill/platform-api';
import { type OutputLanguage, resolveCountryDisplayName } from '@forepath/shared/backend/util-i18n';

/** Address of the company below its name. */
export const issuerAddressLines = (issuer: IssuerProfile, language: OutputLanguage): string[] =>
  [
    issuer.addressLine1 ?? '',
    issuer.addressLine2 ?? '',
    `${issuer.postalCode} ${issuer.city}`,
    resolveCountryDisplayName(issuer.country, language) ?? '',
  ].filter((line) => line.trim().length > 0);
