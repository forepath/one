export interface DeploymentHttpContext {
  /** Human readable provider name used in messages (`GitHub`, `GitLab`, `Jenkins`). */
  providerLabel: string;
  /** What was attempted (`list repositories`, `trigger run`, ...). */
  action: string;
  /** Secret values that must never appear in thrown messages. */
  secrets?: Array<string | null | undefined>;
  timeoutMs?: number;
}

export type DeploymentRequestInit = Omit<RequestInit, 'signal'> & {
  timeoutMs?: number;
  /**
   * Follow up to {@link INTEGRATION_MAX_REDIRECTS} redirects, validating every target against the SSRF policy and
   * dropping credentials on cross-origin hops (signed log download URLs). Without it a 3xx is returned as-is.
   */
  followRedirects?: boolean;
};
