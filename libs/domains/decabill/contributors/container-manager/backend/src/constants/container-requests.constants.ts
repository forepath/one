import { ParseUUIDPipe } from '@nestjs/common';

export const uuidPipe = new ParseUUIDPipe({ version: '4' });

/** Writes start SSH jobs on the host (deploys, Docker setup): same limit as the DNS Manager's writes. */
export const CONTAINER_MANAGER_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
