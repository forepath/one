import { ParseUUIDPipe } from '@nestjs/common';

/** Writes change the firewall or the network of a server, each with a timer for the rollback. */
export const NETWORK_MANAGER_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
export const uuidPipe = new ParseUUIDPipe({ version: '4' });
