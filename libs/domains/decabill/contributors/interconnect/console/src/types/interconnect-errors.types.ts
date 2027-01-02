import type { INTERCONNECT_ERROR_CODES } from '../constants/interconnect-errors.constants';

export type InterconnectErrorCode = (typeof INTERCONNECT_ERROR_CODES)[number];
