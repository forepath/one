/** The server did not answer a moment ago. */
export class ServerNotAskedError extends Error {
  constructor() {
    super('The server does not answer');
    this.name = 'ServerNotAskedError';
  }
}
