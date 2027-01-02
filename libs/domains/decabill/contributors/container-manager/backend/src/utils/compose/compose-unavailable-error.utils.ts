/** The file was not looked at: too much to do, or the worker does not start. */
export class ComposeUnavailableError extends Error {
  constructor() {
    super('Compose files cannot be read at the moment');
  }
}
