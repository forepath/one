import { ParseUUIDPipe } from '@nestjs/common';

export const uuidPipe = new ParseUUIDPipe({ version: '4' });

export const BACKUP_WRITE_THROTTLE = { default: { limit: 20, ttl: 60_000 } } as const;
