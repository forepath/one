import { isAgentTaskResumeSessionSuffix } from '@forepath/agenstra/shared/util-opencode-config';

import {
  CHAT_PLAN_RESUME_SESSION_SUFFIX_PREFIX,
  HANDOFF_PROFILE_RESUME_SESSION_SUFFIX,
  PRIMARY_CHAT_RESUME_SESSION_SUFFIX,
  RESERVED_CHAT_RESUME_SESSION_SUFFIXES,
  TICKET_AUTOMATION_RESUME_SESSION_SUFFIXES,
  USER_CHAT_RESUME_SESSION_SUFFIX_PREFIX,
} from './constants/chat-session.constants';

export function isChatPlanResumeSessionSuffix(suffix: string | undefined): boolean {
  if (suffix === undefined || suffix === PRIMARY_CHAT_RESUME_SESSION_SUFFIX) {
    return false;
  }

  return (
    suffix.startsWith(CHAT_PLAN_RESUME_SESSION_SUFFIX_PREFIX) &&
    suffix.length > CHAT_PLAN_RESUME_SESSION_SUFFIX_PREFIX.length
  );
}

export function buildChatPlanResumeSessionSuffix(planId: string): string {
  return `${CHAT_PLAN_RESUME_SESSION_SUFFIX_PREFIX}${planId}`;
}

export function isReservedChatResumeSessionSuffix(suffix: string | undefined): boolean {
  if (suffix === undefined || suffix === PRIMARY_CHAT_RESUME_SESSION_SUFFIX) {
    return false;
  }

  if (isChatPlanResumeSessionSuffix(suffix) || isAgentTaskResumeSessionSuffix(suffix)) {
    return true;
  }

  return (RESERVED_CHAT_RESUME_SESSION_SUFFIXES as readonly string[]).includes(suffix);
}

/** True for ticket automation hidden sessions (unattended permission / structured turn status). */
export function isTicketAutomationResumeSessionSuffix(suffix: string | undefined): boolean {
  if (suffix === undefined || suffix === PRIMARY_CHAT_RESUME_SESSION_SUFFIX) {
    return false;
  }

  return (TICKET_AUTOMATION_RESUME_SESSION_SUFFIXES as readonly string[]).includes(suffix);
}

/**
 * Unattended hidden sessions (ticket automation, recurring agent task runs): nobody can answer prompts, so they
 * run with the platform automation agent, auto-reply permissions and require the controller trust marker.
 */
export function isUnattendedAutomationResumeSessionSuffix(suffix: string | undefined): boolean {
  return isTicketAutomationResumeSessionSuffix(suffix) || isAgentTaskResumeSessionSuffix(suffix);
}

/**
 * Read-only hidden sessions (plan explore / refine, handoff profile generation): session ruleset with explore tools
 * only; residual permission asks are answered automatically (explore allowed, everything else rejected).
 */
export function isReadOnlyExploreResumeSessionSuffix(suffix: string | undefined): boolean {
  return isChatPlanResumeSessionSuffix(suffix) || suffix === HANDOFF_PROFILE_RESUME_SESSION_SUFFIX;
}

/** Implementation-loop sessions request structured continue/complete turn status. */
export function isTicketAutomationLoopResumeSessionSuffix(suffix: string | undefined): boolean {
  return suffix === '-ticket-auto-loop';
}

export function buildUserChatResumeSessionSuffix(chatId: string): string {
  return `${USER_CHAT_RESUME_SESSION_SUFFIX_PREFIX}${chatId}`;
}
