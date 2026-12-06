import { redactUrl } from '@forepath/shared/shared/util-security';

/** Longest upstream error message written to the logs. */
export const UPSTREAM_LOG_MESSAGE_MAX_LENGTH = 200;

/**
 * Log line for a failed agent-manager request: redacted URL, HTTP status and a single-line, truncated message. Never
 * includes the response body (it can contain workspace data, file contents or secrets).
 */
export function describeUpstreamFailure(url: string, status: number | undefined, message: unknown): string {
  const text = (typeof message === 'string' ? message : Array.isArray(message) ? message.join('; ') : '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim();
  const truncated =
    text.length > UPSTREAM_LOG_MESSAGE_MAX_LENGTH ? `${text.slice(0, UPSTREAM_LOG_MESSAGE_MAX_LENGTH - 1)}…` : text;

  return `Request to ${redactUrl(url)} failed (HTTP ${status ?? 'unknown'})${truncated ? `: ${truncated}` : ''}`;
}
