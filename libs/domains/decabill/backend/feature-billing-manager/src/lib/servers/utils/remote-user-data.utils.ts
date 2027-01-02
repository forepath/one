import { createHash, randomBytes, timingSafeEqual } from 'crypto';

/** Request header carrying the bootstrap token (kept out of URLs so proxies and access logs never see it). */
export const SCRIPT_BOOTSTRAP_TOKEN_HEADER = 'x-decabill-bootstrap-token';

/** Public route prefix (below the global API prefix) serving remote script payloads to the cloud-init stub. */
export const SCRIPT_PAYLOADS_PUBLIC_PATH = 'public/scripts/payloads';

/**
 * Route prefix used by stubs generated before the rename to "Scripts". Still served so servers booting during a
 * deploy keep fetching their payload; deprecated, remove once no stub with this URL can be live (TTL max 24 h).
 */
export const LEGACY_CLOUD_INIT_PAYLOADS_PUBLIC_PATH = 'public/cloud-init/payloads';

/** Deliveries allowed per payload (network retries of the stub; a valid acknowledgement wipes it earlier). */
export const SCRIPT_PAYLOAD_MAX_FETCHES = 5;

export const DEFAULT_SCRIPT_PAYLOAD_TTL_MINUTES = 60;
const MIN_SCRIPT_PAYLOAD_TTL_MINUTES = 5;
const MAX_SCRIPT_PAYLOAD_TTL_MINUTES = 1440;
/** Fetch attempts of the stub and the pause between them (about ten minutes for a slow network bring-up). */
const STUB_FETCH_ATTEMPTS = 60;
const STUB_FETCH_RETRY_SECONDS = 10;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const BOOTSTRAP_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateBootstrapToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Constant-time comparison of a presented token against the stored sha256 hash. */
export function bootstrapTokenMatches(
  token: string | undefined | null,
  storedHash: string | undefined | null,
): boolean {
  if (!token || !storedHash || !BOOTSTRAP_TOKEN_PATTERN.test(token) || !SHA256_HEX_PATTERN.test(storedHash)) {
    return false;
  }

  return timingSafeEqual(Buffer.from(sha256Hex(token), 'hex'), Buffer.from(storedHash, 'hex'));
}

/**
 * Normalizes the public billing API base URL (including the global prefix, e.g. `https://billing.example.com/api`).
 * Only `https:` URLs without credentials, query or fragment are accepted; anything else disables remote delivery.
 */
export function resolvePublicApiBaseUrl(raw: string | undefined | null): string | null {
  const trimmed = raw?.trim();

  if (!trimmed) {
    return null;
  }

  let url: URL;

  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !url.hostname) {
    return null;
  }

  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

export function resolveScriptPayloadTtlMinutes(raw: string | undefined | null): number {
  const parsed = Number.parseInt(raw?.trim() ?? '', 10);

  if (!Number.isFinite(parsed)) {
    return DEFAULT_SCRIPT_PAYLOAD_TTL_MINUTES;
  }

  return Math.min(MAX_SCRIPT_PAYLOAD_TTL_MINUTES, Math.max(MIN_SCRIPT_PAYLOAD_TTL_MINUTES, parsed));
}

/** Only executable scripts can be run by the stub; `#cloud-config` and other formats stay inline. */
export function isRemoteDeliverableScript(plainUserData: string): boolean {
  return plainUserData.startsWith('#!');
}

export function buildScriptPayloadUrl(baseUrl: string, payloadId: string): string {
  return `${baseUrl}/${SCRIPT_PAYLOADS_PUBLIC_PATH}/${encodeURIComponent(payloadId)}`;
}

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export interface RemoteUserDataStubParams {
  payloadUrl: string;
  tenantId: string;
  token: string;
  contentSha256: string;
}

/**
 * Bootstrap stub sent to the provider instead of the full user data: it downloads the payload over TLS, checks its
 * sha256, acknowledges it (which wipes it server-side), runs it from tmpfs through the interpreter named in its shebang
 * (tmpfs is mounted noexec) and removes it again. The exit code of
 * the payload becomes the exit code of the stub, so cloud-init reports failures as before.
 */
export function buildRemoteUserDataStub(params: RemoteUserDataStubParams): string {
  const { payloadUrl, tenantId, token, contentSha256 } = params;

  return `#!/bin/bash
# Decabill remote cloud-init bootstrap: fetches the full user data, verifies it and runs it.
set -u
umask 077
DECABILL_DIR=/run/decabill-bootstrap
DECABILL_FILE="$DECABILL_DIR/user-data"
DECABILL_URL=${shellSingleQuote(payloadUrl)}
DECABILL_TENANT=${shellSingleQuote(tenantId)}
DECABILL_TOKEN=${shellSingleQuote(token)}
DECABILL_SHA256=${shellSingleQuote(contentSha256)}
mkdir -p "$DECABILL_DIR"
decabill_ok=0
for decabill_attempt in $(seq 1 ${STUB_FETCH_ATTEMPTS}); do
  if curl -fsS --proto '=https' --tlsv1.2 --connect-timeout 10 --max-time 120 \\
      -H "x-tenant: $DECABILL_TENANT" -H "${SCRIPT_BOOTSTRAP_TOKEN_HEADER}: $DECABILL_TOKEN" \\
      -o "$DECABILL_FILE" "$DECABILL_URL" \\
    && echo "$DECABILL_SHA256  $DECABILL_FILE" | sha256sum -c --status; then
    decabill_ok=1
    break
  fi
  rm -f "$DECABILL_FILE"
  sleep ${STUB_FETCH_RETRY_SECONDS}
done
if [ "$decabill_ok" != 1 ]; then
  echo "Decabill bootstrap: the cloud-init payload could not be fetched" >&2
  exit 1
fi
curl -fsS --proto '=https' --tlsv1.2 --connect-timeout 10 --max-time 30 -X POST \\
  -H "x-tenant: $DECABILL_TENANT" -H "${SCRIPT_BOOTSTRAP_TOKEN_HEADER}: $DECABILL_TOKEN" \\
  "$DECABILL_URL/ack" >/dev/null 2>&1 || true
unset DECABILL_TOKEN
# /run is mounted noexec: run the payload through the interpreter of its shebang (word splitting keeps its arguments).
IFS= read -r decabill_shebang < "$DECABILL_FILE"
decabill_interpreter="\${decabill_shebang#\\#!}"
$decabill_interpreter "$DECABILL_FILE"
decabill_rc=$?
shred -u "$DECABILL_FILE" 2>/dev/null || rm -f "$DECABILL_FILE"
exit $decabill_rc
`;
}
