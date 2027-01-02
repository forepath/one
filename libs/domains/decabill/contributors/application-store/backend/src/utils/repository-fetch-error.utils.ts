export class RepositoryFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RepositoryFetchError';
  }
}
