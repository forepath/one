import { DECABILL_CONTRIBUTOR_FAMILIES } from './constants/define-decabill.constants';
import {
  type AreaOptions,
  type ContributorOptions,
  defineArea,
  defineContributor,
  type Registration,
} from '@forepath/shared/backend/util-contributors';
export type DecabillContributorFamily = (typeof DECABILL_CONTRIBUTOR_FAMILIES)[number];

/** Root file of an area of Decabill. */
export const defineDecabillArea = (options: AreaOptions): Registration => defineArea(options);

/** Root file of a contributor that only Decabill uses. */
export const defineDecabillContributor = (options: ContributorOptions<DecabillContributorFamily>): Registration =>
  defineContributor(options);
