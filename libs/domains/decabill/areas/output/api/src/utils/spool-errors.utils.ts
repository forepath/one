const PERMANENT_ERROR = 'SpoolPermanentError';

/** For everything that another attempt cannot fix, such as missing data or a document that was sent in the meantime. */
export function permanentSpoolError(message: string): Error {
  const error = new Error(message);

  error.name = PERMANENT_ERROR;

  return error;
}

export function isPermanentSpoolError(error: unknown): boolean {
  return error instanceof Error && error.name === PERMANENT_ERROR;
}

/** Ends the job when something is missing (404), because it cannot appear later. */
export async function endWhenMissing<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    const { getStatus, message } = error as { getStatus?: () => number; message: string };

    throw typeof getStatus === 'function' && getStatus.call(error) === 404 ? permanentSpoolError(message) : error;
  }
}

/** Ends the job when the document was released, sent again or changed in the meantime. */
export function assertDeliveryClaim(current: Date | string | null | undefined, claimedAt: Date | null): void {
  if (claimedAt && (!current || new Date(current).getTime() !== claimedAt.getTime())) {
    throw permanentSpoolError('The document is no longer waiting for this delivery');
  }
}
