import {
  type ContributorUi,
  type ContributorUiOptions,
  registerContributorUi,
} from '@forepath/shared/frontend/util-contributor-ui';

import { AGENSTRA_UI_API_VERSIONS } from '../constants/host-api.constants';

export type AgenstraUi = ContributorUi;
export type AgenstraUiOptions = ContributorUiOptions;

/** Root file of the console part of a contributor in Agenstra. */
export function defineAgenstraContributorUi(options: AgenstraUiOptions): AgenstraUi {
  return registerContributorUi('contributor', AGENSTRA_UI_API_VERSIONS[0], options);
}

/** Root file of the console part of an area in Agenstra. */
export function defineAgenstraAreaUi(options: AgenstraUiOptions): AgenstraUi {
  return registerContributorUi('area', AGENSTRA_UI_API_VERSIONS[0], options);
}
