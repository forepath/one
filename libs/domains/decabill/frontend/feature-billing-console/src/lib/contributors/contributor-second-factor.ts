import type { SecondFactorApi } from '@forepath/decabill/frontend/util-contributor-host';
import {
  IdentitySecondFactorPromptComponent,
  isSecondFactorCodeComplete,
  normalizeSecondFactorCode,
  readSecondFactorChallenge,
  STEP_UP_2FA_INVALID_CODE,
  STEP_UP_2FA_REQUIRED_CODE,
} from '@forepath/identity/frontend';

/** The prompt of the sign-in, for contributors that confirm the signed-in person. */
export const CONTRIBUTOR_SECOND_FACTOR: SecondFactorApi = {
  component: IdentitySecondFactorPromptComponent,
  readChallenge: (error) => readSecondFactorChallenge(error, [STEP_UP_2FA_REQUIRED_CODE, STEP_UP_2FA_INVALID_CODE]),
  isCodeComplete: isSecondFactorCodeComplete,
  normalizeCode: normalizeSecondFactorCode,
};
