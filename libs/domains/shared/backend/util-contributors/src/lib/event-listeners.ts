import { Injectable, Logger } from '@nestjs/common';

import type { HeardEvent } from './event-listener';
import { Registrations } from './registrations';

/** Passes events on to the registrations that listen to them. */
@Injectable()
export class EventListeners {
  private readonly logger = new Logger(EventListeners.name);

  constructor(private readonly registrations: Registrations) {}

  /** Every listener gets the event, also when another one fails. Nothing of it reaches the sender. */
  async deliver(event: HeardEvent): Promise<void> {
    await Promise.all(
      this.registrations.set.registrations.flatMap((registration) =>
        (registration.listens ?? [])
          .filter(({ type }) => type === event.type)
          .map(async ({ run }) => {
            try {
              await this.registrations.instanceOf(registration, run).onEvent(event);
            } catch (error) {
              this.logger.error(`${registration.key} failed on ${event.type}: ${(error as Error).message}`);
            }
          }),
      ),
    );
  }
}
