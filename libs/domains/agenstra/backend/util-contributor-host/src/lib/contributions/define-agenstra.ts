import {
  type ContributorOptions,
  defineContributor,
  type Registration,
} from '@forepath/shared/backend/util-contributors';

import { AGENSTRA_CONTRIBUTOR_FAMILIES } from './constants/define-agenstra.constants';

export type AgenstraContributorFamily = (typeof AGENSTRA_CONTRIBUTOR_FAMILIES)[number];

/** Root file of a contributor for the agent controller or the agent manager of Agenstra. */
export const defineAgenstraContributor = (options: ContributorOptions<AgenstraContributorFamily>): Registration =>
  defineContributor(options);
