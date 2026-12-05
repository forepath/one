import { stripTrailingSlashes } from '@forepath/shared/backend/util-security';

/**
 * Matches HTTP paths served by Bull Board (uses QUEUE_BULL_BOARD_PATH).
 * Used to bypass API guards that conflict with Bull Board's HTTP Basic auth.
 */
export function isBullBoardRequestPath(urlPath: string): boolean {
  const boardPath = stripTrailingSlashes(process.env.QUEUE_BULL_BOARD_PATH?.trim() || '/admin/queues');
  const base = boardPath.startsWith('/') ? boardPath : `/${boardPath}`;
  const path = stripTrailingSlashes(urlPath.split('?')[0] ?? '');

  return path === base || path.startsWith(`${base}/`);
}
