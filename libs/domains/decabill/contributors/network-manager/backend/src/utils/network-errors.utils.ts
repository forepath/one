import { isValidationError, type ValidationResult } from '@decabill/network-manager-api';
import { BadRequestException, ConflictException } from '@nestjs/common';

import { NETWORK_IPS_BUSY_CODE, NETWORK_IPS_NOT_ENABLED_CODE } from '../constants/network-ips.constants';
import { NETWORK_CHANGE_RUNNING_CODE } from '../constants/network-manager.constants';

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function notEnabled(): ConflictException {
  return new ConflictException({
    message: 'IDS / IPS is not enabled for this service',
    code: NETWORK_IPS_NOT_ENABLED_CODE,
  });
}

export function busy(): ConflictException {
  return new ConflictException({ message: 'IDS / IPS is being set up or removed', code: NETWORK_IPS_BUSY_CODE });
}

/** Another change runs, or a previous one still waits for its rollback. */
export function isBusy(error: unknown): boolean {
  return conflictCode(error) === NETWORK_CHANGE_RUNNING_CODE;
}

/** IDS / IPS is being set up or removed by another request or process. */
export function isIpsBusy(error: unknown): boolean {
  return conflictCode(error) === NETWORK_IPS_BUSY_CODE;
}

function conflictCode(error: unknown): unknown {
  const body = error instanceof ConflictException ? error.getResponse() : null;

  return body && typeof body === 'object' ? (body as { code?: unknown }).code : null;
}

export function isForeignKeyViolation(error: unknown): boolean {
  const candidate = error as { code?: string; driverError?: { code?: string } } | null;

  return candidate?.code === '23503' || candidate?.driverError?.code === '23503';
}

export function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; driverError?: { code?: string } } | null;

  return candidate?.code === '23505' || candidate?.driverError?.code === '23505';
}

/** Value of a validation, or a 400 with its message. */
export function unwrap<T>(result: ValidationResult<T>): T {
  if (isValidationError(result)) {
    throw new BadRequestException(result.error);
  }

  return result.value;
}

export function changeRunning(message = 'Another network change is in progress for this service'): ConflictException {
  return new ConflictException({ message, code: NETWORK_CHANGE_RUNNING_CODE });
}
