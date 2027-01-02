type NoticeData = Readonly<Record<string, unknown>>;
type NoticeSeverity = 'success' | 'info' | 'warning' | 'danger';

/** Message in the consoles that follows from an event. */
export interface NoticeRule {
  /** `customer`, `staff` or `signer`. */
  readonly audience: string;
  readonly severity: NoticeSeverity | ((data: NoticeData) => NoticeSeverity | null);
  readonly params: readonly (string | readonly [string, string])[];
  /** Key of the problem that the event reports. */
  readonly resolveKey?: (data: NoticeData) => string | null;
  /** Key of the problem that the event ends. */
  readonly resolves?: (data: NoticeData) => string | null;
}

export type NoticeRules = Readonly<Partial<Record<string, NoticeRule>>>;

/** A person who uses the console right now. */
export interface ConsoleSession {
  userId: string;
  /** With the role that the account has now. */
  isStaff: boolean;
}

export interface ConsoleSessions {
  /** `null` for access tokens, the static credential, locked accounts and accounts of other tenants. */
  find(connection: {
    authorization: string | undefined;
    tenantId: string;
    transport: unknown;
  }): Promise<ConsoleSession | null>;
}
