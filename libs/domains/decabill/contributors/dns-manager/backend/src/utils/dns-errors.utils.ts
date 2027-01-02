import { BadRequestException, ConflictException, ForbiddenException, HttpStatus } from '@nestjs/common';

import { DNS_DOMAIN_ERROR_CODES } from '../constants/dns-manager.constants';

/** Refused change of a domain the operator set to read-only. */
export function readOnlyDomain(): ForbiddenException {
  return new ForbiddenException({
    statusCode: HttpStatus.FORBIDDEN,
    error: 'Forbidden',
    code: DNS_DOMAIN_ERROR_CODES.readOnly,
    message: 'This domain is read-only',
  });
}

/** Says nothing about who has the domain. */
export function alreadyManaged(): ConflictException {
  return new ConflictException({
    statusCode: HttpStatus.CONFLICT,
    error: 'Conflict',
    code: DNS_DOMAIN_ERROR_CODES.alreadyManaged,
    message: 'This domain is already managed',
  });
}

export function domainLimitReached(limit: number): BadRequestException {
  return new BadRequestException({
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    code: DNS_DOMAIN_ERROR_CODES.limitReached,
    message: `The maximum of ${limit} own domains is reached`,
    limit,
  });
}
