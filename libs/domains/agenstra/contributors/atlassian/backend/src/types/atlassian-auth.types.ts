/**
 * Where and how to call Atlassian REST APIs for one connection.
 * - `jiraApiBase`: prefix for `/rest/api/3/...` and `/rest/agile/1.0/...`
 * - `confluenceApiBase`: prefix for Confluence `/rest/api/...` (Cloud: `.../wiki`)
 * - `confluenceOriginBase`: prefix for pagination links that start with `/wiki/...`
 */
export interface AtlassianRequestContext {
  authType: 'app' | 'token';
  jiraApiBase: string;
  confluenceApiBase: string;
  confluenceOriginBase: string;
  authorizationHeader: string;
}

/** Error whose message is safe to show to admins (never contains credentials or upstream bodies). */
export class AtlassianAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AtlassianAuthError';
  }
}

export interface AtlassianAccessToken {
  accessToken: string;
  expiresAt: number;
}
