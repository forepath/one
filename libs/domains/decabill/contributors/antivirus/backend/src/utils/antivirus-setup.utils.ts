/**
 * freshclam `PrivateMirror`: https with host, optional port and optional path only, no credentials (re-checked; the
 * setting has the same pattern).
 */
const MIRROR_URL_PATTERN = /^https:\/\/[A-Za-z0-9.-]{1,253}(?::\d{1,5})?(?:\/[A-Za-z0-9._~/-]*)?$/;

export function resolveAntivirusMirrorUrl(raw: string | undefined): string | null {
  const value = raw?.trim() ?? '';

  // The URL ends up in the install script: it is only returned when the whole value matches the pattern.
  if (value.length <= 512 && MIRROR_URL_PATTERN.test(value)) {
    return value;
  }

  return null;
}
