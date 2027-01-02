import { CUSTOMER_ACCOUNT_LOCKED_CODE } from '@forepath/decabill/backend/util-contributor-host';
import { ForbiddenException, HttpStatus } from '@nestjs/common';

/** A customer may not undo a lock of the staff (cloud and DNS accounts), like any action on a suspended service. */
export function customerAccountLocked(): ForbiddenException {
  return new ForbiddenException({
    statusCode: HttpStatus.FORBIDDEN,
    error: 'Forbidden',
    code: CUSTOMER_ACCOUNT_LOCKED_CODE,
    message: 'This account is locked. Please contact support.',
  });
}
