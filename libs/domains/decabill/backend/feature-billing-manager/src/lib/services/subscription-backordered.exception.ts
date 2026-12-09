import { BadRequestException } from '@nestjs/common';

/**
 * A plan order could not be placed now and became a backorder instead (stock or provider capacity). Same 400 and
 * message as before for API clients; callers that place orders on the customer's behalf (the cart checkout) read
 * the backorder id from it.
 */
export class SubscriptionBackorderedException extends BadRequestException {
  constructor(
    message: string,
    readonly backorderId: string,
  ) {
    super(message);
  }
}
