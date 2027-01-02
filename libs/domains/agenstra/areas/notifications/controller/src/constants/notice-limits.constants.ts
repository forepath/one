/** At most this many accounts keep a copy of a notice. */
export const MAX_NOTICE_RECIPIENTS = 5_000;

/** Notices of one provider for one workspace. */
export const PROVIDER_NOTICE_LIMIT = { events: 20, windowMs: 60_000 } as const;

export const MAX_PROVIDER_CODE_LENGTH = 120;
export const MAX_PROVIDER_MESSAGE_LENGTH = 500;

export const WORKSPACE_NAME_TTL_MS = 60_000;
export const MAX_WORKSPACE_NAMES = 500;
