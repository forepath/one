import { BadGatewayException, BadRequestException, HttpException, NotFoundException } from '@nestjs/common';

import { DEPLOYMENT_PROVIDER_MESSAGE_MAX_LENGTH } from './constants/deployment-http.constants';
import type { DeploymentHttpContext } from './deployment-http.types';

/**
 * Removes secrets and credential-like values from a provider message, collapses whitespace and caps the length.
 */
export function sanitizeDeploymentProviderMessage(
  message: string | null | undefined,
  secrets: Array<string | null | undefined> = [],
  maxLength = DEPLOYMENT_PROVIDER_MESSAGE_MAX_LENGTH,
): string {
  let out = String(message ?? '');

  for (const secret of secrets) {
    if (secret && secret.length >= 4) {
      out = out.split(secret).join('[redacted]');
    }
  }

  out = out
    .replace(/-----BEGIN [^-]+-----[\s\S]*?(-----END [^-]+-----|$)/g, '[redacted]')
    .replace(/\b(Bearer|Basic|token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|glpat-[A-Za-z0-9_-]{10,})\b/g, '[redacted]')
    .replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi, '$1[redacted]@')
    .replace(/\s+/g, ' ')
    .trim();

  if (out.length > maxLength) {
    out = `${out.slice(0, Math.max(0, maxLength - 1))}…`;
  }

  return out;
}

/** Extracts a human readable message from a provider error body (JSON `message` / `error` / `errors`, or text). */
export function extractDeploymentProviderErrorMessage(body: string): string {
  const text = (body ?? '').trim();

  if (!text) {
    return '';
  }

  try {
    const json = JSON.parse(text) as unknown;

    if (json && typeof json === 'object') {
      const o = json as Record<string, unknown>;
      const parts: string[] = [];

      if (typeof o['message'] === 'string') {
        parts.push(o['message']);
      } else if (o['message'] && typeof o['message'] === 'object') {
        parts.push(JSON.stringify(o['message']));
      }

      if (typeof o['error_description'] === 'string') {
        parts.push(o['error_description']);
      } else if (typeof o['error'] === 'string') {
        parts.push(o['error']);
      }

      if (Array.isArray(o['errors'])) {
        for (const e of o['errors'].slice(0, 5)) {
          if (typeof e === 'string') {
            parts.push(e);
          } else if (e && typeof e === 'object' && typeof (e as Record<string, unknown>)['message'] === 'string') {
            parts.push((e as Record<string, string>)['message']);
          }
        }
      }

      return parts.join('; ');
    }
  } catch {
    // not JSON
  }

  // Plain-text / HTML bodies are never reflected: they may be arbitrary content of whatever answered the request.
  return '';
}

/** Maps a non-2xx provider response to a Nest exception with a sanitized message. */
export function deploymentProviderHttpError(status: number, body: string, ctx: DeploymentHttpContext): HttpException {
  const detail = sanitizeDeploymentProviderMessage(extractDeploymentProviderErrorMessage(body), ctx.secrets);
  const base = `${ctx.providerLabel}: failed to ${ctx.action}`;
  const withDetail = detail ? `${base} (HTTP ${status}: ${detail})` : `${base} (HTTP ${status})`;

  if (status === 404) {
    return new NotFoundException(detail ? `${base}: not found (${detail})` : `${base}: not found`);
  }

  if (status === 400 || status === 409 || status === 422) {
    return new BadRequestException(withDetail);
  }

  if (status === 401) {
    return new BadGatewayException(`${base}: authentication failed (HTTP 401)`);
  }

  if (status === 403) {
    return new BadGatewayException(detail ? `${base}: access denied (${detail})` : `${base}: access denied (HTTP 403)`);
  }

  if (status === 429) {
    return new BadGatewayException(`${base}: rate limited (HTTP 429)`);
  }

  return new BadGatewayException(withDetail);
}
