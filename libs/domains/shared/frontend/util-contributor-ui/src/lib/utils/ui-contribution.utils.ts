import type { ContributorUi, UiContribution } from '../types/contributor-ui.types';

export interface UiContributionType<T> {
  /** Name with the application in front, for example `decabill.service-tab`. */
  readonly id: string;
  (value: T): UiContribution<T>;
}

/** A place in the console that contributors can add something to. */
export function defineUiContributionType<T>(id: string): UiContributionType<T> {
  return Object.assign((value: T): UiContribution<T> => ({ type: id, value }), { id });
}

/** What one registration adds to a place, in the order of its root file. */
export function listContributions<T, NoticeContext>(
  ui: Pick<ContributorUi<NoticeContext>, 'contributes'>,
  type: UiContributionType<T>,
): T[] {
  return (ui.contributes ?? []).filter((entry) => entry.type === type.id).map((entry) => entry.value as T);
}
