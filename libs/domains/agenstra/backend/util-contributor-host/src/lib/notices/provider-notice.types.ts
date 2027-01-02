export type ProviderNoticeSeverity = 'success' | 'info' | 'warning' | 'danger';

/**
 * Notice of a pluggable provider (provisioning, context import). Ids, names and counts only: never credentials,
 * tokens, URLs with credentials or raw provider error texts.
 */
export interface ProviderNotice {
  /** Provider-local code (`quota_low`); published as `<providerKey>.<code>`. A code already prefixed is kept. */
  code: string;
  severity: ProviderNoticeSeverity;
  /** Primitive values for the console text (non-primitive values are dropped). */
  params?: Record<string, string | number | boolean | null>;
  /** Plain-text message for consoles without a presenter for the code. */
  defaultMessage?: { en?: string; de?: string };
  /** Workspace the notice belongs to (defaults to the workspace of the call, if any). */
  clientId?: string | null;
}

/**
 * The condition behind an earlier warning / error notice cleared (e.g. the quota is sufficient again). Resolves the
 * open notices with the same code and workspace; `recovery` is sent only when one was open.
 */
export interface ProviderNoticeResolution {
  /** Code of the notice to resolve (as passed to the sink; qualified the same way). */
  code: string;
  /** Workspace of the notice (a bound workspace wins). */
  clientId?: string | null;
  /** Plain-text "back to normal" message (severity success). */
  recovery?: { defaultMessage: { en?: string; de?: string } };
}

/** Optional sink in a provider's call context; it never throws. */
export interface ProviderNotifySink {
  (notice: ProviderNotice): void;
  /** Resolves earlier notices (see {@link ProviderNoticeResolution}); optional for custom sinks. */
  resolve?: (resolution: ProviderNoticeResolution) => void;
}
