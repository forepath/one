import { BadRequestException } from '@nestjs/common';

/**
 * Validates and normalizes an admin supplied provider base URL: absolute `http(s)` URL, no credentials, query or
 * fragment, trailing slashes stripped.
 */
export function normalizeDeploymentBaseUrl(raw: string): string {
  const trimmed = (raw ?? '').trim();

  if (!trimmed) {
    throw new BadRequestException('Base URL must not be empty');
  }

  let parsed: URL;

  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException('Base URL must be an absolute http(s) URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new BadRequestException('Base URL must be an absolute http(s) URL');
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestException('Base URL must not contain credentials');
  }

  if (parsed.search || trimmed.includes('?')) {
    throw new BadRequestException('Base URL must not contain a query string');
  }

  if (parsed.hash || trimmed.includes('#')) {
    throw new BadRequestException('Base URL must not contain a fragment');
  }

  const path = parsed.pathname.replace(/\/+$/, '');

  return `${parsed.protocol}//${parsed.host}${path}`;
}

/**
 * URL-encodes one caller supplied path segment. Rejects empty, dot and control-character segments so encoded values
 * can never traverse the provider API path.
 */
export function encodeDeploymentPathSegment(value: string, label = 'Path segment'): string {
  const v = typeof value === 'string' ? value.trim() : '';

  // eslint-disable-next-line no-control-regex
  if (!v || v === '.' || v === '..' || /[\u0000-\u001f\u007f]/.test(v)) {
    throw new BadRequestException(`${label} is invalid`);
  }

  return encodeURIComponent(v);
}

export function buildDeploymentBasicAuthHeader(username: string, secret: string): string {
  return `Basic ${Buffer.from(`${username}:${secret}`, 'utf8').toString('base64')}`;
}
