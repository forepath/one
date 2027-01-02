/** Empty suffix is the primary chat session. */
export const PRIMARY_CHAT_RESUME_SESSION_SUFFIX = '';

/** Prefix for user-created chat session suffixes (`-chat-{uuid}`). */
export const USER_CHAT_RESUME_SESSION_SUFFIX_PREFIX = '-chat-';

/**
 * Hidden read-only session in which an agent describes itself when a peer requests its missing handoff profile
 * (explore tools only, like plan sessions, but with the default agent and plain answers).
 */
export const HANDOFF_PROFILE_RESUME_SESSION_SUFFIX = '-handoff-profile';

/** Prefix for chat plan-mode hidden sessions (`-plan-{planId}`). */
export const CHAT_PLAN_RESUME_SESSION_SUFFIX_PREFIX = '-plan-';

/**
 * Reserved resumeSessionSuffix values used by background/hidden flows.
 * These must never collide with user-visible chat session suffixes.
 * Dynamic `-plan-{uuid}` and `-task-{uuid}` suffixes are also reserved via
 * `isChatPlanResumeSessionSuffix` and `isAgentTaskResumeSessionSuffix`.
 */
export const RESERVED_CHAT_RESUME_SESSION_SUFFIXES = [
  '-prompt-enhance',
  '-ticket-body',
  '-ticket-auto-pre',
  '-ticket-auto-loop',
  '-ticket-auto-commit-msg',
  HANDOFF_PROFILE_RESUME_SESSION_SUFFIX,
] as const;

/** Reserved suffixes used by autonomous ticket-run sessions. */
export const TICKET_AUTOMATION_RESUME_SESSION_SUFFIXES = [
  '-ticket-auto-pre',
  '-ticket-auto-loop',
  '-ticket-auto-commit-msg',
] as const;
