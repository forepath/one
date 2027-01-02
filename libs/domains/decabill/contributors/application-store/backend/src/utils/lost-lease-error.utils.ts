/** Another process works on it now: whatever this one still wanted to do is not its business any more. */
export class LostLeaseError extends Error {
  constructor() {
    super('Another process continues the operation');
  }
}
