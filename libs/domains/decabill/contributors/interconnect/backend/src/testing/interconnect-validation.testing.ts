import { type ValidationResult, isValidationError } from '@decabill/network-manager-api';

export function value<T>(result: ValidationResult<T>): T {
  if (isValidationError(result)) throw new Error(result.error);

  return result.value;
}

export function fails(result: ValidationResult<unknown>): boolean {
  return isValidationError(result);
}

export const MEMBER = '11111111-1111-4111-8111-111111111111';
export const SUBNET = '22222222-2222-4222-8222-222222222222';
export const context = { memberIds: new Set([MEMBER]), subnetIds: new Set([SUBNET]) };
