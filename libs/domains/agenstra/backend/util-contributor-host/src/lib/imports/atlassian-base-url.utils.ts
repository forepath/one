import { stripTrailingSlashes } from '@forepath/shared/backend/util-security';

/** Address of a site as it is stored and as requests start with it. */
export function normalizeAtlassianBaseUrl(raw: string): string {
  const trimmed = stripTrailingSlashes(raw.trim());
  const parsed = new URL(trimmed);

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Atlassian base URL must be http(s)');
  }

  // Atlassian Cloud serves Jira at /rest and Confluence at /wiki/rest. Admin UI links often include /wiki/…;
  // keep site origin only so callers can append /rest/… or /wiki/rest/… exactly once.
  if (parsed.hostname === 'atlassian.net' || parsed.hostname.endsWith('.atlassian.net')) {
    const portPart = parsed.port ? `:${parsed.port}` : '';

    return `${parsed.protocol}//${parsed.hostname}${portPart}`;
  }

  return trimmed;
}
