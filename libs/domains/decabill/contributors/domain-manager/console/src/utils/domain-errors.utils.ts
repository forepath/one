import { domainAvailabilityLabel, domainProblemLabel } from '../labels/domain-manager.labels';
import type { DomainAvailability } from '../types/domain-manager.types';

interface DomainErrorBody {
  code?: unknown;
  message?: unknown;
  reason?: unknown;
  availability?: unknown;
}

/** Localized text of a failed domain request: known codes, else the message of the server. */
export function domainErrorMessage(error: unknown): string {
  const body = (error as { error?: DomainErrorBody } | null)?.error;

  switch (body && typeof body === 'object' ? body.code : null) {
    case 'DOMAIN_INVALID_NAME':
      return $localize`:@@domain-manager-errorInvalidName:Enter a valid domain, for example example.com.`;
    case 'DOMAIN_TLD_NOT_OFFERED':
      return $localize`:@@domain-manager-errorTld:This domain ending is not offered.`;
    case 'DOMAIN_NOT_AVAILABLE':
      return typeof body?.availability === 'string'
        ? domainAvailabilityLabel(body.availability as DomainAvailability)
        : $localize`:@@domain-manager-errorNotRegistered:The domain is not registered yet and cannot be transferred.`;
    case 'DOMAIN_PREMIUM':
      return $localize`:@@domain-manager-errorPremium:Premium domains are not offered.`;
    case 'DOMAIN_ALREADY_MANAGED':
      return $localize`:@@domain-manager-errorManaged:This domain is already managed.`;
    case 'DOMAIN_CONTACT_REQUIRED':
      return $localize`:@@domain-manager-errorContactRequired:Choose the owner of the domain.`;
    case 'DOMAIN_CONTACT_INCOMPLETE':
      return $localize`:@@domain-manager-errorContactIncomplete:The contact lacks details this domain ending requires. Edit the contact and add them.`;
    case 'DOMAIN_CONTACT_IN_USE':
      return $localize`:@@domain-manager-errorContactInUse:The contact belongs to a domain and cannot be deleted.`;
    case 'DOMAIN_AUTH_CODE_REQUIRED':
      return $localize`:@@domain-manager-errorAuthCode:Enter the transfer code (auth code) of the current registrar.`;
    case 'DOMAIN_ACCOUNT_REQUIRED':
      return $localize`:@@domain-manager-errorAccount:Existing domains can only be connected from your own domain account.`;
    case 'DOMAIN_NOT_IN_ACCOUNT':
      return $localize`:@@domain-manager-errorNotInAccount:The domain is not in this domain account.`;
    case 'DOMAIN_NOT_SUPPORTED':
      return $localize`:@@domain-manager-errorNotSupported:The registrar does not support this for the domain ending.`;
    case 'DOMAIN_BUSY':
      return $localize`:@@domain-manager-errorBusy:Another change of this domain is running. Please try again in a moment.`;
    case 'DOMAIN_INACTIVE':
      return $localize`:@@domain-manager-errorInactive:This is not possible in the current state of the domain.`;
    case 'DOMAIN_PRICE_UNAVAILABLE':
      return $localize`:@@domain-manager-errorPrice:There is no price for this domain at the moment. Please try again later.`;
    case 'DOMAIN_REGISTRAR_ERROR':
      return (
        domainProblemLabel(typeof body?.reason === 'string' ? body.reason : 'rejected') ??
        $localize`:@@domain-manager-problemOther:The registrar refused the request.`
      );
  }

  const message = (body && typeof body === 'object' ? body.message : null) ?? (error as { message?: unknown })?.message;

  if (Array.isArray(message)) return message.join(', ');

  return typeof message === 'string' && message
    ? message
    : $localize`:@@domain-manager-errorGeneric:The request failed. Please try again.`;
}
