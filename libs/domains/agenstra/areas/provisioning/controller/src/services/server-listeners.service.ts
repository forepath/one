import {
  PROVISIONED_SERVER_LISTENERS,
  type ProvisionedServerListener,
  type ProvisionedServerRecord,
} from '@agenstra/provisioning-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Injectable, Logger } from '@nestjs/common';

/** Other areas that want to hear of servers. They register themselves, this area knows none of them. */
@Injectable()
export class ServerListenersService {
  private readonly logger = new Logger(ServerListenersService.name);

  constructor(private readonly registrations: Registrations) {}

  announceCreated(server: ProvisionedServerRecord, userId?: string): void {
    this.tellListeners((listener) => listener.onCreated?.(server, userId));
  }

  announceRemoved(server: ProvisionedServerRecord, userId?: string): void {
    this.tellListeners((listener) => listener.onRemoved?.(server, userId));
  }

  /** All of them start at once. Nobody waits for the end. */
  private tellListeners(tell: (listener: ProvisionedServerListener) => void | Promise<void>): void {
    for (const { registration, value } of this.registrations.contributions(PROVISIONED_SERVER_LISTENERS)) {
      const run = async (): Promise<void> => await tell(value);

      run().catch((error: Error) =>
        this.logger.debug(`"${registration.key}" failed after the change of a server: ${error.message}`),
      );
    }
  }
}
