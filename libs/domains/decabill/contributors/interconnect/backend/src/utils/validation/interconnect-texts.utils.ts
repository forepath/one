import type { ValidationResult } from '@decabill/network-manager-api';

import {
  INTERCONNECT_NAME_PATTERN,
  INTERCONNECT_TEXT_PATTERN,
  MAX_INTERCONNECT_DESCRIPTION_LENGTH,
  MAX_INTERCONNECT_MEMBER_NAME_LENGTH,
  MAX_INTERCONNECT_NETWORK_NAME_LENGTH,
  MAX_INTERCONNECT_POLICY_COMMENT_LENGTH,
} from '../../constants/interconnect-limits.constants';

export function validateName(raw: unknown, max: number, label: string): ValidationResult<string> {
  if (typeof raw !== 'string') return { error: `${label} must be a string` };

  const value = raw.trim().replace(/\s+/g, ' ');

  if (!value) return { error: `${label} is required` };

  if (value.length > max) return { error: `${label} must be at most ${max} characters` };

  if (!INTERCONNECT_NAME_PATTERN.test(value)) return { error: `${label} contains unsupported characters` };

  return { value };
}

export function validateNetworkName(raw: unknown): ValidationResult<string> {
  return validateName(raw, MAX_INTERCONNECT_NETWORK_NAME_LENGTH, 'Name');
}

export function validateMemberName(raw: unknown): ValidationResult<string> {
  return validateName(raw, MAX_INTERCONNECT_MEMBER_NAME_LENGTH, 'Name');
}

/** Free text (descriptions); empty allowed. */
export function validateDescription(raw: unknown, max = MAX_INTERCONNECT_DESCRIPTION_LENGTH): ValidationResult<string> {
  if (raw === undefined || raw === null) return { value: '' };

  if (typeof raw !== 'string') return { error: 'Description must be a string' };

  const value = raw.trim().replace(/\s+/g, ' ');

  if (value.length > max) return { error: `Description must be at most ${max} characters` };

  if (!INTERCONNECT_TEXT_PATTERN.test(value)) return { error: 'Description contains unsupported characters' };

  return { value };
}

/** Policy rule / BGP peer comments (same character set as Network Manager rule comments). */
export function validateComment(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) return { value: '' };

  if (typeof raw !== 'string') return { error: 'Comment must be a string' };

  const value = raw.trim().replace(/\s+/g, ' ');

  if (value.length > MAX_INTERCONNECT_POLICY_COMMENT_LENGTH) {
    return { error: `Comment must be at most ${MAX_INTERCONNECT_POLICY_COMMENT_LENGTH} characters` };
  }

  if (value && !INTERCONNECT_NAME_PATTERN.test(value)) return { error: 'Comment contains unsupported characters' };

  return { value };
}
