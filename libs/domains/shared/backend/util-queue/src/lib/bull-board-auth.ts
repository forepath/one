import { isProductionLikeEnvironment } from '@forepath/shared/backend/util-security';
import type { LoggerService } from '@nestjs/common';

import { createBullBoardAuthMiddleware } from './bull-board-auth.middleware';
import { isBullBoardAuthConfigured, readBullBoardAuthConfig } from './queue-connection.config';
import { shouldEnableBullBoard } from './queue-role';

export function createBullBoardAuthMiddlewareFromEnv(): ReturnType<typeof createBullBoardAuthMiddleware> {
  return createBullBoardAuthMiddleware(readBullBoardAuthConfig());
}

/**
 * Ensures Bull Board is not exposed without credentials. Production-like runs (anything but an explicit
 * `NODE_ENV=development` / `test`, including an unset `NODE_ENV`) refuse to start unless both
 * `QUEUE_BULL_BOARD_USERNAME` and `QUEUE_BULL_BOARD_PASSWORD` are set; development only warns (the dashboard then
 * rejects every request).
 */
export function assertBullBoardAuthConfigured(logger?: Pick<LoggerService, 'warn' | 'error'>): void {
  if (!shouldEnableBullBoard() || isBullBoardAuthConfigured()) {
    return;
  }

  const message = isProductionLikeEnvironment()
    ? 'QUEUE_BULL_BOARD_USERNAME and QUEUE_BULL_BOARD_PASSWORD must both be set when Bull Board is enabled'
    : 'QUEUE_BULL_BOARD_PASSWORD must be set when Bull Board is enabled (QUEUE_BULL_BOARD_USERNAME defaults to admin)';

  if (isProductionLikeEnvironment()) {
    throw new Error(message);
  }

  logger?.warn(`${message}; Bull Board will reject requests until configured`);
}
