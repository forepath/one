import { assertRegistrationKey, type RegistrationKind } from '@forepath/shared/shared/util-contributor-contract';

import type { ContributorUi, ContributorUiOptions } from '../types/contributor-ui.types';

/** Builds the marked object that a console accepts. Each console offers its own function around this one. */
export function registerContributorUi<NoticeContext>(
  kind: RegistrationKind,
  apiVersion: number,
  options: ContributorUiOptions<NoticeContext>,
): ContributorUi<NoticeContext> {
  assertRegistrationKey(options.key);

  return Object.freeze({ ...options, registration: 1 as const, kind, apiVersion });
}

export function isContributorUi(value: unknown): value is ContributorUi {
  const candidate = value as Partial<ContributorUi> | null;

  return (
    typeof candidate === 'object' &&
    candidate?.registration === 1 &&
    typeof candidate.key === 'string' &&
    typeof candidate.displayName === 'function' &&
    (candidate.kind === 'area' || candidate.kind === 'contributor')
  );
}
