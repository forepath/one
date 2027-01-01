/** Limits how much of something one customer has running at the same time in this process. */
export class CustomerShare {
  private readonly running = new Map<string, number>();

  constructor(private readonly max: number) {}

  isFull(userId: string): boolean {
    return (this.running.get(userId) ?? 0) >= this.max;
  }

  /** Runs it, or throws the given error when the customer has enough running. */
  async run<T>(userId: string, full: () => Error, action: () => Promise<T>): Promise<T> {
    if (this.isFull(userId)) throw full();

    this.running.set(userId, (this.running.get(userId) ?? 0) + 1);

    try {
      return await action();
    } finally {
      const left = (this.running.get(userId) ?? 1) - 1;

      if (left > 0) this.running.set(userId, left);
      else this.running.delete(userId);
    }
  }
}
