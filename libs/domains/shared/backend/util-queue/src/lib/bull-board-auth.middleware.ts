import { createHash, timingSafeEqual } from 'node:crypto';

import type { NextFunction, Request, Response } from 'express';

export interface BullBoardAuthCredentials {
  username: string;
  password: string;
}

/**
 * Constant-time comparison that hashes both values first, so neither the content nor the length of the expected
 * credential leaks through response timing (same pattern as `secretsEqual` / `safeEqualOtelSecret`).
 */
function safeEqualString(left: string, right: string): boolean {
  const leftDigest = createHash('sha256').update(left, 'utf8').digest();
  const rightDigest = createHash('sha256').update(right, 'utf8').digest();

  return timingSafeEqual(leftDigest, rightDigest);
}

function parseBasicAuthHeader(header: string | undefined): { username: string; password: string } | null {
  if (!header?.startsWith('Basic ')) {
    return null;
  }

  const encoded = header.slice('Basic '.length).trim();
  let decoded: string;

  try {
    decoded = Buffer.from(encoded, 'base64').toString('utf8');
  } catch {
    return null;
  }

  const separatorIndex = decoded.indexOf(':');

  if (separatorIndex < 0) {
    return null;
  }

  return {
    username: decoded.slice(0, separatorIndex),
    password: decoded.slice(separatorIndex + 1),
  };
}

function sendUnauthorized(res: Response): void {
  res.setHeader('WWW-Authenticate', 'Basic realm="Bull Board"');
  res.status(401).send('Authentication required');
}

/**
 * HTTP Basic authentication for Bull Board (Express adapter).
 * Rejects all requests when username or password is not configured (fail closed).
 */
export function createBullBoardAuthMiddleware(
  credentials: BullBoardAuthCredentials,
): (req: Request, res: Response, next: NextFunction) => void {
  const expectedUsername = credentials.username;
  const expectedPassword = credentials.password;

  return (req, res, next) => {
    if (!expectedPassword || !expectedUsername) {
      sendUnauthorized(res);

      return;
    }

    const provided = parseBasicAuthHeader(req.headers.authorization);

    if (!provided) {
      sendUnauthorized(res);

      return;
    }

    // Compare both values unconditionally so a wrong username takes as long as a wrong password.
    const usernameMatches = safeEqualString(provided.username, expectedUsername);
    const passwordMatches = safeEqualString(provided.password, expectedPassword);

    if (!usernameMatches || !passwordMatches) {
      sendUnauthorized(res);

      return;
    }

    next();
  };
}
