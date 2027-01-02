import type { AppInstallationStatusCode } from '../../types/application-store.types';

export class SwarmOperationError extends Error {
  constructor(
    readonly code: AppInstallationStatusCode,
    message: string,
  ) {
    super(message);
  }
}
