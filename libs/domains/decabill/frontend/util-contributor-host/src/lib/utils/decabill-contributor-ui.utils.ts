import {
  type ContributorUi,
  type ContributorUiOptions,
  registerContributorUi,
} from '@forepath/shared/frontend/util-contributor-ui';

import { DECABILL_UI_API_VERSIONS } from '../constants/host-api.constants';
import type { DecabillNotificationContext } from '../types/notification-context.types';

export type DecabillUi = ContributorUi<DecabillNotificationContext>;
export type DecabillUiOptions = ContributorUiOptions<DecabillNotificationContext>;

/** Root file of the console part of a contributor in Decabill. */
export function defineDecabillContributorUi(options: DecabillUiOptions): DecabillUi {
  return registerContributorUi('contributor', DECABILL_UI_API_VERSIONS[0], options);
}

/** Root file of the console part of an area in Decabill. */
export function defineDecabillAreaUi(options: DecabillUiOptions): DecabillUi {
  return registerContributorUi('area', DECABILL_UI_API_VERSIONS[0], options);
}
