import { domainToASCII } from 'node:url';

import { assertPatScopes, isAdministrativeRole, UserRole } from '@forepath/identity/backend';

import type { QuickSearchArea, QuickSearchUser } from './quick-search.types';

export const QUICK_SEARCH_MIN_LENGTH = 2;
export const QUICK_SEARCH_MAX_LENGTH = 100;
const MAX_WORDS = 6;

/** Usable query text, or null when there is nothing worth searching for. */
export function normalizeQuickSearchQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;

  const query = raw
    .slice(0, QUICK_SEARCH_MAX_LENGTH)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return query.length >= QUICK_SEARCH_MIN_LENGTH ? query : null;
}

/** ILIKE pattern that finds the text literally (`%`, `_` and `\` are no wildcards). */
export function literalLikePattern(text: string, position: 'anywhere' | 'start' = 'anywhere'): string {
  const escaped = text.replace(/[\\%_]/g, (char) => `\\${char}`);

  return position === 'start' ? `${escaped}%` : `%${escaped}%`;
}

export function quickSearchWords(query: string): string[] {
  return [...new Set(query.split(' ').filter(Boolean))].slice(0, MAX_WORDS);
}

/** Forms a word is looked up in: international domain names are stored in ASCII form. */
export function wordForms(word: string, domainNames = false): string[] {
  const ascii = domainNames && /[\u0080-\uffff]/.test(word) ? domainToASCII(word) : '';

  return ascii ? [word, ascii] : [word];
}

export const isAddressLike = (word: string): boolean => /[.:]/.test(word);

export interface QuickSearchAccessRule {
  area: QuickSearchArea;
  /** PAT scopes of the list route of the same records; a token needs all of them. */
  scopes: readonly string[];
  /** Records whose list route is closed to managers. */
  adminOnly?: boolean;
}

/** Same roles and scopes as the list route of the records. Customer records always need an account to belong to. */
export function maySearch(user: QuickSearchUser, rule: QuickSearchAccessRule): boolean {
  if (rule.area === 'customer') {
    if (!user.userId) return false;
  } else if (!user.isApiKeyAuth) {
    if (!isAdministrativeRole(user.userRole)) return false;

    if (rule.adminOnly && user.userRole !== UserRole.ADMIN) return false;
  }

  return coversScopes(user, rule.scopes);
}

/** Sessions are bound by their role only; access tokens also by their scopes, MCP calls by the administrators' rules. */
export function coversScopes(user: QuickSearchUser, scopes: readonly string[]): boolean {
  if (scopes.some((scope) => user.blockedAreas?.includes(scope.replace(/:(read|write|admin)$/, '')))) return false;

  try {
    assertPatScopes(user, ...scopes);

    return true;
  } catch {
    return false;
  }
}
