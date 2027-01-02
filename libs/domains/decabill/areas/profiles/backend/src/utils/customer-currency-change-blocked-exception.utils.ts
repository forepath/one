import type { CustomerCurrencyBlocker } from '@decabill/profiles-api';
import { ConflictException } from '@nestjs/common';

/** The answer names what has to be closed before the currency of a customer can change. */
export class CustomerCurrencyChangeBlockedException extends ConflictException {
  constructor(readonly blockers: CustomerCurrencyBlocker[]) {
    super({
      statusCode: 409,
      error: 'Conflict',
      message: `The billing currency can only be changed while nothing is open (${blockers
        .map(({ count, reason }) => `${count} ${reason.replace('_', ' ')}`)
        .join(', ')})`,
      blockers,
    });
  }
}
