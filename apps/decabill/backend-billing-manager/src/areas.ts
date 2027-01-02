import files from '@decabill/files';
import signing from '@decabill/signing';
import taxCurrency from '@decabill/tax-currency';
import type { Registration } from '@forepath/shared/backend/util-contributors';

/** Business areas of Decabill that are libraries of their own. The others are still part of the feature library. */
export const AREAS: readonly Registration[] = [files, signing, taxCurrency];
