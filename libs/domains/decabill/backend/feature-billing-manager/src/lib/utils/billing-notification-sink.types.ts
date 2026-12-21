/** Severity of a module notice (toast colour in the consoles). */
export type BillingModuleNoticeSeverity = 'success' | 'info' | 'warning' | 'danger';

/**
 * A notice of an add-on / provider / stack / script module about one service. Decabill resolves the recipients (the
 * owner of the subscription / item plus staff with "customer events"; without a target: admins and managers) and
 * publishes it as webhook and live notification `addon.notice`.
 */
export interface BillingModuleNotice {
  /**
   * Namespaced code `<moduleKey>.<code>` (lowercase, dashes of the module key as underscores, e.g.
   * `update_manager.reboot_required`); codes of other namespaces are dropped.
   */
  code: string;
  severity: BillingModuleNoticeSeverity;
  /** Ids, numbers, names and counts only (primitives; strings are capped). Never secrets, logs or addresses. */
  params?: Record<string, string | number | boolean | null>;
  /** Plain-text fallback for consoles without a presenter for the code. */
  defaultMessage?: { en?: string; de?: string };
  subscriptionId?: string;
  itemId?: string;
}

/**
 * The condition a module notice reported is over (e.g. the resident virus scanner runs again). Open notices of the same
 * code and target turn resolved for all recipients; with `recovery`, a success notice `<code>.resolved` is sent too
 * (only when something was open).
 */
export interface BillingModuleNoticeResolution {
  /** Code of the original (warning / danger) notice, e.g. `antivirus.daemon_inactive`. */
  code: string;
  subscriptionId?: string;
  itemId?: string;
  recovery?: {
    /** Plain-text recovery message for consoles without a presenter for `<code>.resolved`. */
    defaultMessage: { en?: string; de?: string };
    /** Ids, numbers, names and counts only. */
    params?: Record<string, string | number | boolean | null>;
  };
}

/**
 * Fire-and-forget notifier handed to modules (lifecycle, job, metrics and meter contexts). Never throws; invalid or
 * rate-limited notices are dropped. Warning and danger notices stay a current problem in the consoles until the module
 * calls `resolve` for the same code and target (`resolve` is optional on the type: sinks of older hosts lack it).
 */
export type BillingNotificationSink = ((notice: BillingModuleNotice) => void) & {
  resolve?: (resolution: BillingModuleNoticeResolution) => void;
};
