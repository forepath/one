const BUSY_ERROR_NAME = 'OpencodeAgentBusyError';

/** Raised when an operation waited too long for earlier operations of the same agent. */
export function operationBusyError(): Error {
  const error = new Error('The environment configuration is being applied. Try again in a moment.');

  error.name = BUSY_ERROR_NAME;

  return error;
}

export function isOperationBusy(error: unknown): error is Error {
  return error instanceof Error && error.name === BUSY_ERROR_NAME;
}
