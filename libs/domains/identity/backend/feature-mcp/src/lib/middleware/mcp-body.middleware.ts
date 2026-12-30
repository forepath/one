import { isMcpRequestPath } from '@forepath/shared/backend/util-http-context';
import type { NextFunction, Request, Response } from 'express';

const CONTENT_TYPE = Symbol('mcp.content_type');

type McpRequest = Request & { [CONTENT_TYPE]?: string };

/**
 * Keeps the global body parsers away from the MCP endpoint: requests may carry encoded files above their limit, and
 * nothing of the body should be read before the caller is authenticated. Register it before the parsers; the endpoint
 * reads the body itself ({@link readMcpBody}).
 */
export function createMcpBodyMiddleware() {
  return function mcpBody(req: Request, _res: Response, next: NextFunction): void {
    if (isMcpRequestPath(req.originalUrl ?? req.url ?? '')) {
      (req as McpRequest)[CONTENT_TYPE] = req.headers['content-type'];
      delete req.headers['content-type'];
    }

    next();
  };
}

export function getMcpContentType(req: Request): string | undefined {
  return (req as McpRequest)[CONTENT_TYPE] ?? req.headers['content-type'];
}

/** Why a body was not accepted; the rest of it stays unread, so the connection must be closed. */
export type McpBodyProblem = 'too_large' | 'timeout' | 'aborted';

/** The request body, or the reason it was not read completely. */
export async function readMcpBody(req: Request, maxBytes: number, timeoutMs: number): Promise<Buffer | McpBodyProblem> {
  if (Number(req.headers['content-length'] ?? 0) > maxBytes) {
    return 'too_large';
  }

  const chunks: Buffer[] = [];
  let size = 0;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<'timeout'>((resolve) => (timer = setTimeout(() => resolve('timeout'), timeoutMs)));
  // The answer needs the connection: stopping early must not destroy it.
  const body = req.iterator({ destroyOnReturn: false });

  try {
    for (;;) {
      const next = await Promise.race([body.next(), timeout]);

      if (next === 'timeout') {
        return 'timeout';
      }

      if (next.done) {
        return Buffer.concat(chunks);
      }

      size += (next.value as Buffer).length;

      if (size > maxBytes) {
        return 'too_large';
      }

      chunks.push(next.value as Buffer);
    }
  } catch {
    // The client went away; not an error of the server.
    return 'aborted';
  } finally {
    clearTimeout(timer);
  }
}

/** Characters JSON allows before a message, and the bytes of a byte order mark. */
const LEADING_BYTES = new Set([0x20, 0x09, 0x0a, 0x0d, 0xef, 0xbb, 0xbf]);
const MAX_LEADING_BYTES = 1024;

/**
 * Whether the body can be a single JSON-RPC message. Batches would multiply every limit that counts requests; the
 * protocol dropped them in 2025-06-18. Looks at the first bytes only: the check runs before any limit on parsing.
 */
export function isSingleMessage(body: Buffer): boolean {
  let start = 0;

  while (start < MAX_LEADING_BYTES && LEADING_BYTES.has(body[start])) {
    start += 1;
  }

  return start < MAX_LEADING_BYTES && body[start] !== 0x5b;
}
