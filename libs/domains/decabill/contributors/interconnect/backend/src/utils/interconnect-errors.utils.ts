import { isValidationError, type ValidationResult } from '@decabill/network-manager-api';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';

import {
  INTERCONNECT_LIMIT_REACHED_CODE,
  INTERCONNECT_READ_ONLY_CODE,
} from '../constants/interconnect-codes.constants';
import type { InterconnectAccessOptions } from '../types/interconnect-access.types';

export function getCallerId(options: InterconnectAccessOptions): string {
  if (!options.userId) throw new BadRequestException('User not authenticated');

  return options.userId;
}

/** The value of a check, or 400 with what is wrong. */
export function unwrap<T>(result: ValidationResult<T>): T {
  if (isValidationError(result)) throw new BadRequestException(result.error);

  return result.value;
}

export function limitReached(message: string): ConflictException {
  return new ConflictException({ message, code: INTERCONNECT_LIMIT_REACHED_CODE });
}

export function readOnlyError(): ForbiddenException {
  return new ForbiddenException({
    message: 'Interconnect changes are not available',
    code: INTERCONNECT_READ_ONLY_CODE,
  });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Like {@link errorMessage}, but with the text inside the answer of a conflict. */
export function conflictMessage(error: unknown): string {
  if (error instanceof ConflictException) {
    const response = error.getResponse();

    if (typeof response === 'object' && response && 'message' in response) {
      return String((response as { message: unknown }).message);
    }
  }

  return errorMessage(error);
}
