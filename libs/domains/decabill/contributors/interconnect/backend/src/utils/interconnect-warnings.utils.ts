import { INTERCONNECT_WARNING_MESSAGES } from '../constants/interconnect-warnings.constants';
import type {
  InterconnectWarning,
  InterconnectWarningCode,
  InterconnectWarningParams,
} from '../types/interconnect-warnings.types';

/** A warning with its English fallback message. */
export function interconnectWarning(
  code: InterconnectWarningCode,
  params?: InterconnectWarningParams,
): InterconnectWarning {
  const message = INTERCONNECT_WARNING_MESSAGES[code].replace(/\{(\w+)\}/g, (_, name: string) =>
    String(params?.[name]),
  );

  return { code, ...(params ? { params } : {}), message };
}
