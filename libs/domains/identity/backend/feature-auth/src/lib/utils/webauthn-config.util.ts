import {
  DEFAULT_DEVELOPMENT_CORS_ORIGINS,
  isDevelopmentLikeEnvironment,
  stripTrailingSlashes,
} from '@forepath/shared/backend/util-security';

/** WebAuthn relying party of this API: who credentials are bound to and which console origins may use them. */
export interface WebAuthnRelyingParty {
  /** RP ID: a registrable domain (e.g. `example.com`) or `localhost`; never an IP address. */
  rpId: string;
  /** Display name shown by authenticators (`PRODUCT_NAME`, falls back to `Forepath`). */
  rpName: string;
  /** Exact console origins accepted in `clientDataJSON` (scheme + host + port). */
  origins: string[];
}

const DNS_LABEL_PATTERN = /^[a-z0-9-]{1,63}$/;
const DIGITS_PATTERN = /^[0-9]+$/;

function splitList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => stripTrailingSlashes(entry.trim()))
    .filter((entry) => entry.length > 0);
}

/** `true` for hostnames WebAuthn can use as RP ID (no IP addresses, no ports, lowercase DNS labels). */
export function isValidRpId(rpId: string): boolean {
  if (rpId.length === 0 || rpId.length > 253) {
    return false;
  }

  const labels = rpId.split('.');

  // IPv4 literals (every label numeric) are not valid RP IDs; IPv6 literals fail the label check (`:`).
  if (labels.every((label) => DIGITS_PATTERN.test(label))) {
    return false;
  }

  return labels.every((label) => DNS_LABEL_PATTERN.test(label) && !label.startsWith('-') && !label.endsWith('-'));
}

/**
 * Normalized origin when `value` is a WebAuthn-capable console origin: `https://…`, or `http://localhost[:port]`
 * (the only insecure origin browsers accept for WebAuthn). IP-address hosts are rejected (not valid RP IDs, e.g. the
 * desktop consoles on `http://127.0.0.1:<port>`).
 */
function toWebAuthnOrigin(value: string): { origin: string; hostname: string } | null {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return null;
  }

  const hostname = url.hostname.toLowerCase();

  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && hostname === 'localhost')) {
    return null;
  }

  if (!isValidRpId(hostname)) {
    return null;
  }

  return { origin: url.origin, hostname };
}

/** `true` when `hostname` is the RP ID or one of its subdomains. */
function isHostWithinRpId(hostname: string, rpId: string): boolean {
  return hostname === rpId || hostname.endsWith(`.${rpId}`);
}

/**
 * WebAuthn relying party from the environment, or `null` when WebAuthn cannot be offered:
 *
 * - `WEBAUTHN_ORIGINS`: console origins (comma separated). Defaults to the `CORS_ORIGIN` list (without `*`); in
 *   development / test runs without either, the local console dev servers on `http://localhost:<port>`.
 * - `WEBAUTHN_RP_ID`: defaults to the hostname of the first usable origin.
 * - `PRODUCT_NAME`: display name.
 *
 * Origins outside the RP ID (and non-HTTPS origins other than `http://localhost`) are dropped.
 */
export function resolveWebAuthnRelyingParty(env: NodeJS.ProcessEnv = process.env): WebAuthnRelyingParty | null {
  let candidates = splitList(env.WEBAUTHN_ORIGINS);

  if (candidates.length === 0) {
    candidates = splitList(env.CORS_ORIGIN).filter((entry) => entry !== '*');
  }

  if (candidates.length === 0 && isDevelopmentLikeEnvironment(env)) {
    candidates = [...DEFAULT_DEVELOPMENT_CORS_ORIGINS];
  }

  const parsed = candidates
    .map((entry) => toWebAuthnOrigin(entry))
    .filter((entry): entry is { origin: string; hostname: string } => entry !== null);
  const configuredRpId = env.WEBAUTHN_RP_ID?.trim().toLowerCase();
  const rpId = configuredRpId || parsed[0]?.hostname;

  if (!rpId || !isValidRpId(rpId)) {
    return null;
  }

  const origins = [...new Set(parsed.filter((entry) => isHostWithinRpId(entry.hostname, rpId)).map((e) => e.origin))];

  if (origins.length === 0) {
    return null;
  }

  return {
    rpId,
    rpName: env.PRODUCT_NAME?.trim() || 'Forepath',
    origins,
  };
}
