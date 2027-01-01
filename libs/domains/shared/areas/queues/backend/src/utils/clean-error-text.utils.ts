import { sanitizeLogPayload } from '@forepath/shared/backend/util-http-context';
import { REDACTED_VALUE, redactUrl } from '@forepath/shared/shared/util-security';

import { MAX_ERROR_LENGTH } from '../constants/queues.constants';

const URL = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi;
/** Keys, tokens and hashes are long and mix letters with digits. Ids with hyphens stay readable. */
const LONG_SECRET = /\b(?=[\w+/=]*\d)(?=[\w+/=]*[a-z])[\w+/=]{24,}/gi;
/** The server behind a link helps, the sign-in and the values in it do not. */
const withoutSecrets = (url: string): string => redactUrl(url).replace(`${REDACTED_VALUE}@`, '');

/** An error text for administrators: what went wrong, without addresses, links with parameters and secrets. */
export function cleanErrorText(text: string | null | undefined): string | null {
  const firstLine = text?.split('\n').find((line) => line.trim());

  if (!firstLine) return null;

  const cleaned = String(sanitizeLogPayload(firstLine.replace(URL, withoutSecrets))).replace(LONG_SECRET, '[hidden]');

  return cleaned.length > MAX_ERROR_LENGTH ? `${cleaned.slice(0, MAX_ERROR_LENGTH)}…` : cleaned;
}
