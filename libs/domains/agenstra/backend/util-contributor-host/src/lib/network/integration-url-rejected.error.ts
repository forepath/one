/** Rejection of an outbound integration URL (SSRF policy). The message is safe to show to admins. */
export class IntegrationUrlRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IntegrationUrlRejectedError';
  }
}
