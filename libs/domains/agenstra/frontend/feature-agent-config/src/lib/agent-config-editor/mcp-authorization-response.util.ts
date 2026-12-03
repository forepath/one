/** Authorization response the user copied from the browser after signing in to an MCP server's identity provider. */
export type ParsedMcpAuthorizationResponse =
  | { ok: true; code: string; state: string; iss?: string }
  | { ok: false; reason: 'empty' | 'missing' | 'denied'; detail?: string };

/**
 * Reads `code`, `state` and `iss` (RFC 9207) from the address the identity provider redirected the browser to: a full
 * URL, or only its query string. An `error` response (the user denied access) is reported as `denied`.
 */
export function parseMcpAuthorizationResponse(input: string): ParsedMcpAuthorizationResponse {
  const trimmed = input.trim();

  if (!trimmed) {
    return { ok: false, reason: 'empty' };
  }

  let params: URLSearchParams;

  try {
    params = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
      ? new URL(trimmed).searchParams
      : new URLSearchParams(trimmed.replace(/^[?#]/, ''));
  } catch {
    return { ok: false, reason: 'missing' };
  }

  const error = params.get('error')?.trim();

  if (error) {
    const description = params.get('error_description')?.trim();

    return { ok: false, reason: 'denied', detail: description || error };
  }

  // Repeated parameters are ambiguous (the server rejects them as well).
  if (params.getAll('code').length !== 1 || params.getAll('state').length !== 1 || params.getAll('iss').length > 1) {
    return { ok: false, reason: 'missing' };
  }

  const code = params.get('code')?.trim();
  const state = params.get('state')?.trim();
  const iss = params.get('iss')?.trim();

  if (!code || !state) {
    return { ok: false, reason: 'missing' };
  }

  return iss ? { ok: true, code, state, iss } : { ok: true, code, state };
}
