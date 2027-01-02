import { RegistrarError } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';

import { DOMAIN_ERROR_CODES } from '../constants/domain-manager.constants';
import type { DomainErrorKey } from '../types/domain-manager.types';

export function domainBadRequest(
  key: DomainErrorKey,
  message: string,
  extra: Record<string, unknown> = {},
): BadRequestException {
  return new BadRequestException({
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    code: DOMAIN_ERROR_CODES[key],
    message,
    ...extra,
  });
}

export function domainConflict(key: DomainErrorKey, message: string): ConflictException {
  return new ConflictException({
    statusCode: HttpStatus.CONFLICT,
    error: 'Conflict',
    code: DOMAIN_ERROR_CODES[key],
    message,
  });
}

/** Problems of the account at the registrar, not of the order. */
const ACCOUNT_CODES: ReadonlySet<string> = new Set([
  'credentials_rejected',
  'ip_not_allowed',
  'insufficient_balance',
  'rate_limited',
]);

export function isAccountProblem(code: string): boolean {
  return ACCOUNT_CODES.has(code);
}

/** The registrar does not let us in at all; over as soon as it answers a read. */
export function isAccessProblem(code: string): boolean {
  return code === 'credentials_rejected' || code === 'ip_not_allowed';
}

/**
 * Answer for a failed action: a stable reason, never the text of the registrar. `hideAccount`: the caller is a customer
 * and the account is the operator's, so trouble with it only shows as a disturbance.
 */
export function toDomainHttpException(error: unknown, hideAccount = false): Error {
  if (!(error instanceof RegistrarError)) {
    return error as Error;
  }

  if (hideAccount && isAccountProblem(error.code)) {
    return toDomainHttpException(new RegistrarError('Registrar account', 'not_sent', 'unreachable'));
  }

  const body = { code: DOMAIN_ERROR_CODES.registrar, message: 'The registrar refused the request', reason: error.code };

  return error.outcome === 'refused' && error.code !== 'rate_limited'
    ? new BadRequestException({ statusCode: HttpStatus.BAD_REQUEST, error: 'Bad Request', ...body })
    : new ServiceUnavailableException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        ...body,
        message: 'The registrar cannot be reached at the moment',
      });
}

export function domainNotSupported(): BadRequestException {
  return domainBadRequest('notSupported', 'The registrar does not support this for the domain');
}
