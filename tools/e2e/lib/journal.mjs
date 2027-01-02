const FILE = 'journal.json';

/**
 * Remembers everything that was created, so that it can be removed even after a run that failed. An entry is written
 * as soon as it exists, and it stays until it is really gone.
 */
export class Journal {
  constructor(state) {
    this.state = state;
  }

  list() {
    return this.state.read(FILE, []);
  }

  add(entry) {
    this.state.write(FILE, [...this.list(), entry]);

    return entry;
  }

  /**
   * Newest first, because later entries use earlier ones. What cannot be removed is tried once more at the end and
   * then reported.
   */
  async cleanUp(remove) {
    let failed = [];

    for (let round = 0; round < 2; round += 1) {
      failed = [];

      for (const entry of this.list().reverse()) {
        try {
          await remove(entry);
          this.forget(entry);
        } catch (error) {
          failed.push({ ...entry, error: error.message });
        }
      }

      if (failed.length === 0) break;
    }

    return failed;
  }

  forget(entry) {
    const key = JSON.stringify(entry);

    this.state.write(
      FILE,
      this.list().filter((other) => JSON.stringify(other) !== key),
    );
  }
}
