import { ParseUUIDPipe } from '@nestjs/common';

/** Changes of customers reach servers in the background, each with a confirmed change of Network. Same limit as there. */
export const INTERCONNECT_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

export const uuidPipe = new ParseUUIDPipe({ version: '4' });
