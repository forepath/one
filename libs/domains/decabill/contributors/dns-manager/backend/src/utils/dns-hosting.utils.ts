import { CustomerCloudAccountMode, type DnsZoneRecord } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, HttpStatus } from '@nestjs/common';

import { DNS_ACCOUNT_ERROR_CODES } from '../constants/dns-manager.constants';

/** `prohibited`: only the operator's DNS; `required`: only accounts of the customer. Subdomains are not affected. */
export function isHostingAllowed(
  zone: Pick<DnsZoneRecord, 'customerDnsAccountId'>,
  mode: CustomerCloudAccountMode,
): boolean {
  return zone.customerDnsAccountId
    ? mode !== CustomerCloudAccountMode.PROHIBITED
    : mode !== CustomerCloudAccountMode.REQUIRED;
}

/** Applies to admins as well, like the cloud account of a server order. */
export function assertHostingAllowed(
  zone: Pick<DnsZoneRecord, 'customerDnsAccountId'>,
  mode: CustomerCloudAccountMode,
): void {
  if (isHostingAllowed(zone, mode)) return;

  const inAccount = !!zone.customerDnsAccountId;

  throw new BadRequestException({
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    code: inAccount ? DNS_ACCOUNT_ERROR_CODES.prohibited : DNS_ACCOUNT_ERROR_CODES.required,
    message: inAccount
      ? 'The plan of this service does not allow domains in own DNS accounts'
      : 'The plan of this service needs domains in an own DNS account',
  });
}
