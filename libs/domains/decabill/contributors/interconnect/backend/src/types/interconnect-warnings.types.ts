import type { INTERCONNECT_WARNING_CODES } from '../constants/interconnect-warnings.constants';

export type InterconnectWarningCode = (typeof INTERCONNECT_WARNING_CODES)[number];

export type InterconnectWarningParams = Record<string, string | number>;

export interface InterconnectWarning {
  code: InterconnectWarningCode;
  params?: InterconnectWarningParams;
  /** English fallback text. */
  message: string;
}
