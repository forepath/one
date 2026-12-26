export type CloudProviderErrorCode =
  | 'invalid_input'
  | 'credentials'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'capacity'
  | 'timeout'
  | 'unavailable'
  | 'failed';

/** Provider failure with a message that is safe to show: no credentials, no raw response bodies. */
export class CloudProviderError extends Error {
  constructor(
    readonly code: CloudProviderErrorCode,
    message: string,
    /** Error code of the provider's API, when it sent one. */
    readonly providerCode?: string,
    /** Server left behind by a failed creation whose cleanup failed as well; it may still cost money. */
    readonly leftoverServerId?: string,
  ) {
    super(message);
    this.name = 'CloudProviderError';
  }
}

const MAX_MESSAGE_LENGTH = 300;

/** Failed creation whose resources could not be removed: names them, so nobody has to search for them. */
export function withLeftovers(error: unknown, leftovers: string, serverId?: string): CloudProviderError {
  const { code, message, providerCode } =
    error instanceof CloudProviderError
      ? error
      : { code: 'failed' as const, message: 'The server could not be created', providerCode: undefined };

  return new CloudProviderError(code, `${message}. Not removed: ${leftovers}`, providerCode, serverId);
}

/** Shortens provider text to one line and removes credential values that it may repeat. */
export function safeProviderMessage(message: unknown, secrets: readonly string[]): string {
  let text = typeof message === 'string' ? message : '';

  for (const secret of secrets) {
    if (secret.length >= 6) {
      text = text.split(secret).join('***');
    }
  }

  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_MESSAGE_LENGTH);
}

export function codeForHttpStatus(status: number | undefined): CloudProviderErrorCode {
  switch (status) {
    case undefined:
      return 'unavailable';
    case 400:
    case 422:
      return 'invalid_input';
    case 401:
      return 'credentials';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    default:
      return status >= 500 || status === 429 ? 'unavailable' : 'failed';
  }
}
