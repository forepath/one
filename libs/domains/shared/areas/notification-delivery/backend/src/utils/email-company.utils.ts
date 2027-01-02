import type { EmailCompanyFrom } from '../types/email-company.types';
import type { NotificationDeliverySettings } from '../types/notification-delivery-settings.types';

function toCountryName(iso2: string | undefined): string | undefined {
  const code = iso2?.toUpperCase();

  if (!code) return undefined;

  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The company of the emails. Without one the issuer of the invoices is used. */
export function resolveEmailCompanyFrom(settings: NotificationDeliverySettings): EmailCompanyFrom | undefined {
  const name = settings.companyName ?? settings.issuerName;

  if (!name) return undefined;

  const postalCode = settings.companyPostalCode ?? settings.issuerPostalCode;
  const city = settings.companyCity ?? settings.issuerCity;
  const vatId = settings.companyVatId ?? settings.issuerVatId;
  const email = settings.companyEmail ?? settings.issuerEmail;
  const lines = [
    settings.companyAddressLine1 ?? settings.issuerAddressLine1,
    [postalCode, city].filter(Boolean).join(' '),
    toCountryName(settings.companyCountry ?? settings.issuerCountry),
  ].filter((line): line is string => !!line?.trim());

  return { name, lines, ...(vatId ? { vatId } : {}), ...(email ? { email } : {}) };
}
